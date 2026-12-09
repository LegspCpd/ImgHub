/**
 * EdgeOne Pages 数据库适配器
 *
 * 直接使用项目「KV 存储」中绑定的命名空间（变量名默认 img_url，可用 KV_BINDING 修改），
 * 复用原有基于 KV 的全部业务逻辑（文件记录、设置、会话、索引、分块等）。
 *
 * EdgeOne KV 没有元数据与过期时间，且 key 仅允许字母、数字、下划线，因此：
 *   - 业务键统一十六进制编码后写入；
 *   - 元数据写入旁路键 "m_" + hex(业务键)；
 *   - expiration / expirationTtl 记录在旁路键中，读取时惰性删除。
 */

import { getExpiresAt, buildExpiryMarkerKey } from './fileExpiryHelpers.js';

const META_PREFIX = 'm_';
const MAX_PHYSICAL_KEY_BYTES = 512;

function hexEncode(text) {
    const bytes = new TextEncoder().encode(String(text));
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
        out += bytes[i].toString(16).padStart(2, '0');
    }
    return out;
}

function hexDecode(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return new TextDecoder().decode(bytes);
}

function metaKey(key) {
    return META_PREFIX + hexEncode(key);
}

function toStoreValue(value) {
    if (value === undefined || value === null) return '';
    return String(value);
}

function looksLikeKV(value) {
    return !!value
        && typeof value.get === 'function'
        && typeof value.put === 'function'
        && typeof value.delete === 'function'
        && typeof value.list === 'function';
}

/**
 * 以项目绑定的 EdgeOne KV 实现的存储，接口与 Cloudflare KV 保持一致
 */
class BoundKV {
    constructor(env) {
        this.env = env || {};
        const configuredName = typeof this.env.KV_BINDING === 'string' && this.env.KV_BINDING.trim()
            ? this.env.KV_BINDING.trim()
            : 'img_url';

        let bindingName = configuredName;
        let kv = this.env[configuredName];

        // 绑定变量名与约定不一致时，自动在环境里找 KV 绑定
        if (!looksLikeKV(kv)) {
            kv = undefined;
            for (const key of Object.keys(this.env)) {
                if (looksLikeKV(this.env[key])) {
                    bindingName = key;
                    kv = this.env[key];
                    break;
                }
            }
        }

        this.bindingName = bindingName;
        this.kv = kv;
    }

    binding() {
        if (!this.kv) {
            throw new Error(`KV binding not found (expected "${this.bindingName}"). 请在项目「KV 存储」中绑定命名空间，变量名称填 img_url；或用 KV_BINDING 指定你绑定时的变量名称。当前环境变量: ${Object.keys(this.env).join(', ')}`);
        }
        return this.kv;
    }

    physicalKey(key) {
        const physical = hexEncode(key);
        if (physical.length > MAX_PHYSICAL_KEY_BYTES) {
            throw new Error(`KV key too long: ${physical.length} bytes (limit ${MAX_PHYSICAL_KEY_BYTES})`);
        }
        return physical;
    }

    async readMeta(key) {
        const raw = await this.binding().get(metaKey(key));
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch (err) {
            return null;
        }
    }

    async remove(key) {
        await Promise.all([
            this.binding().delete(this.physicalKey(key)).catch(() => undefined),
            this.binding().delete(metaKey(key)).catch(() => undefined),
        ]);
    }

    async put(key, value, options) {
        options = options || {};
        const metadata = options.metadata === undefined ? null : options.metadata;

        let expiresAt = null;
        if (typeof options.expirationTtl === 'number') {
            expiresAt = Date.now() + options.expirationTtl * 1000;
        } else if (typeof options.expiration === 'number') {
            expiresAt = options.expiration * 1000;
        }

        await this.binding().put(this.physicalKey(key), toStoreValue(value));

        if (metadata !== null || expiresAt !== null) {
            await this.binding().put(metaKey(key), JSON.stringify({ metadata, expiresAt }));
        } else {
            await this.binding().delete(metaKey(key));
        }
    }

    async getMetaAndCheck(key) {
        const meta = await this.readMeta(key);
        if (meta && meta.expiresAt && meta.expiresAt <= Date.now()) {
            await this.remove(key);
            return null;
        }
        return meta;
    }

    async get(key, options) {
        options = options || {};
        const meta = await this.getMetaAndCheck(key);
        let value = await this.binding().get(this.physicalKey(key));
        if (value === null || value === undefined) return null;
        if (options.type === 'json') {
            try {
                value = JSON.parse(value);
            } catch (err) {
                return null;
            }
        }
        if (options.type === 'arrayBuffer') {
            return new TextEncoder().encode(String(value)).buffer;
        }
        return value;
    }

    async getWithMetadata(key, options) {
        options = options || {};
        const meta = await this.getMetaAndCheck(key);
        let value = await this.binding().get(this.physicalKey(key));

        if (value === null || value === undefined) {
            await this.binding().delete(metaKey(key)).catch(() => undefined);
            return { value: null, metadata: null };
        }

        if (options.type === 'json') {
            try {
                value = JSON.parse(value);
            } catch (err) {
                value = null;
            }
        }

        return { value, metadata: meta ? meta.metadata : null };
    }

    async delete(key) {
        await this.remove(key);
    }

    async list(options) {
        options = options || {};
        const prefix = options.prefix || '';
        const physicalPrefix = hexEncode(prefix);

        const names = [];
        let cursor;
        for (;;) {
            const listOptions = { prefix: physicalPrefix, limit: 256 };
            if (cursor) listOptions.cursor = cursor;
            const page = await this.binding().list(listOptions);
            const pageKeys = (page && page.keys) || [];
            for (const item of pageKeys) {
                const key = item && item.key;
                if (typeof key !== 'string') continue;
                if (key.startsWith(META_PREFIX)) continue;
                names.push(hexDecode(key));
            }
            if (!page || page.complete || !page.cursor) break;
            cursor = page.cursor;
        }

        const keys = [];
        const batchSize = 25;
        for (let i = 0; i < names.length; i += batchSize) {
            const batch = names.slice(i, i + batchSize);
            const metas = await Promise.all(batch.map((name) => this.readMeta(name)));
            for (let j = 0; j < batch.length; j++) {
                const name = batch[j];
                const meta = metas[j];
                if (meta && meta.expiresAt && meta.expiresAt <= Date.now()) {
                    await this.remove(name);
                    continue;
                }
                keys.push({ name, metadata: meta ? meta.metadata : null });
            }
        }

        return {
            keys,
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
    return new KVAdapter(new BoundKV(env));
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
