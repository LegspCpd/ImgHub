/**
 * EdgeOne Pages 数据库适配器
 *
 * EdgeOne Makers 的 KV 只能在 Edge Functions 中使用，Cloud Functions（上传、文件代理
 * 需要 6MB 请求体）拿不到 KV 绑定。因此由 edge-functions/kv.js 暴露 POST /kv 代理
 * KV 操作，这里通过 HTTP 访问同一个 KV 命名空间，复用原有基于 KV 的全部业务逻辑。
 *
 * 访问口令与 Edge Function 保持一致：KV_BRIDGE_TOKEN，未设置时回退 BASIC_PASS、AUTH_CODE。
 * 站点地址由网关在运行时写入 env.__KV_BASE。
 */

import { getExpiresAt, buildExpiryMarkerKey } from './fileExpiryHelpers.js';

const TOKEN_HEADER = 'x-kv-token';

function resolveToken(env) {
    env = env || {};
    const explicit = typeof env.KV_BRIDGE_TOKEN === 'string' ? env.KV_BRIDGE_TOKEN.trim() : '';
    if (explicit) return explicit;
    const pass = typeof env.BASIC_PASS === 'string' ? env.BASIC_PASS : '';
    if (pass) return 'basic:' + pass;
    const code = typeof env.AUTH_CODE === 'string' ? env.AUTH_CODE : '';
    if (code) return 'auth:' + code;
    return '';
}

function resolveBase(env) {
    const base = env && env.__KV_BASE;
    return typeof base === 'string' ? base.replace(/\/+$/, '') : '';
}

/**
 * 通过 Edge Function 访问 KV 的客户端，接口与 Cloudflare KV 保持一致
 */
class RemoteKV {
    constructor(env) {
        this.env = env || {};
        this.base = resolveBase(env);
        this.token = resolveToken(env);
    }

    async call(payload) {
        if (!this.base) throw new Error('KV bridge base is not set');
        if (!this.token) throw new Error('KV bridge token is not configured: set KV_BRIDGE_TOKEN or BASIC_PASS');

        const response = await fetch(this.base + '/kv', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                [TOKEN_HEADER]: this.token,
            },
            body: JSON.stringify(payload),
        });

        if (!response.ok) {
            const message = await response.text().catch(() => '');
            throw new Error(`KV bridge ${payload.op} failed: ${response.status} ${message} (base=${this.base}; headers=${(this.env && this.env.__KV_DEBUG) || ''})`);
        }

        return await response.json();
    }

    async put(key, value, options) {
        options = options || {};
        let expiresAt = null;
        if (typeof options.expirationTtl === 'number') {
            expiresAt = Date.now() + options.expirationTtl * 1000;
        } else if (typeof options.expiration === 'number') {
            expiresAt = options.expiration * 1000;
        }

        const payload = { op: 'put', key, value: value === undefined || value === null ? '' : value };
        if (options.metadata !== undefined) payload.metadata = options.metadata;
        if (expiresAt !== null) payload.expiresAt = expiresAt;

        await this.call(payload);
    }

    async get(key, options) {
        options = options || {};
        const result = await this.call({ op: 'get', key });
        if (result.value === null || result.value === undefined) return null;
        if (options.type === 'json') {
            try {
                return JSON.parse(result.value);
            } catch (err) {
                return null;
            }
        }
        return result.value;
    }

    async getWithMetadata(key, options) {
        options = options || {};
        const result = await this.call({ op: 'get', key });
        if (result.value === null || result.value === undefined) {
            return { value: null, metadata: null };
        }
        let value = result.value;
        if (options.type === 'json') {
            try {
                value = JSON.parse(result.value);
            } catch (err) {
                value = null;
            }
        }
        return { value, metadata: result.metadata === undefined ? null : result.metadata };
    }

    async delete(key) {
        await this.call({ op: 'delete', key });
    }

    async list(options) {
        options = options || {};
        const result = await this.call({ op: 'list', prefix: options.prefix || '' });
        return {
            keys: result.keys || [],
            cursor: null,
            list_complete: true,
        };
    }
}

/**
 * KV 适配器类，保持与原有 KV 接口的兼容性
 */
class KVAdapter {
    constructor(kv) {
        this.kv = kv;
    }

    async put(key, value, options) {
        options = options || {};
        // 有效期文件记录先写到期标记再写记录：标记写入失败时记录不会写入，不会出现清理任务找不到的文件；
        // 记录写入失败留下的标记，清理时发现记录不存在会删除。所有写入记录的路径（上传、修改、移动、恢复）都经过这里
        const expiresAt = key.startsWith('manage@') ? null : getExpiresAt(options.metadata);
        if (expiresAt !== null) {
            await this.kv.put(buildExpiryMarkerKey(expiresAt, key), '');
        }
        return await this.kv.put(key, value, options);
    }

    async get(key, options) {
        options = options || {};
        return await this.kv.get(key, options);
    }

    async getWithMetadata(key, options) {
        options = options || {};
        return await this.kv.getWithMetadata(key, options);
    }

    async delete(key, options) {
        options = options || {};
        return await this.kv.delete(key, options);
    }

    async list(options) {
        options = options || {};
        return await this.kv.list(options);
    }

    async putFile(fileId, value, options) {
        return await this.put(fileId, value, options);
    }

    async getFile(fileId, options) {
        return await this.getWithMetadata(fileId, options);
    }

    async getFileWithMetadata(fileId, options) {
        return await this.getWithMetadata(fileId, options);
    }

    async deleteFile(fileId, options) {
        return await this.delete(fileId, options);
    }

    async listFiles(options) {
        return await this.list(options);
    }

    async putSetting(key, value, options) {
        return await this.put(key, value, options);
    }

    async getSetting(key, options) {
        return await this.get(key, options);
    }

    async deleteSetting(key, options) {
        return await this.delete(key, options);
    }

    async listSettings(options) {
        return await this.list(options);
    }

    async putIndexOperation(operationId, operation, options) {
        const key = 'manage@index@operation_' + operationId;
        return await this.put(key, JSON.stringify(operation), options);
    }

    async getIndexOperation(operationId, options) {
        const key = 'manage@index@operation_' + operationId;
        const result = await this.get(key, options);
        return result ? JSON.parse(result) : null;
    }

    async deleteIndexOperation(operationId, options) {
        const key = 'manage@index@operation_' + operationId;
        return await this.delete(key, options);
    }

    async listIndexOperations(options) {
        const listOptions = Object.assign({}, options, {
            prefix: 'manage@index@operation_'
        });
        const result = await this.list(listOptions);

        const operations = [];
        for (const item of result.keys) {
            const operationData = await this.get(item.name);
            if (operationData) {
                const operation = JSON.parse(operationData);
                operations.push({
                    id: item.name.replace('manage@index@operation_', ''),
                    type: operation.type,
                    timestamp: operation.timestamp,
                    data: operation.data,
                    processed: false
                });
            }
        }

        return operations;
    }
}

/**
 * 创建数据库适配器
 * @param {Object} env - 环境变量
 * @returns {Object} 数据库适配器实例
 */
export function createDatabaseAdapter(env) {
    return new KVAdapter(new RemoteKV(env));
}

export function getDatabase(env) {
    return createDatabaseAdapter(env);
}

/**
 * 检查数据库配置
 * @param {Object} env - 环境变量
 * @returns {Object} 配置信息
 */
export function checkDatabaseConfig(env) {
    return {
        hasD1: false,
        hasKV: true,
        usingD1: false,
        usingKV: true,
        configured: true,
    };
}
