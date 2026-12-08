/**
 * EdgeOne Pages 数据库适配器
 *
 * EdgeOne Pages Cloud Functions 运行在 Node.js 环境，没有 Cloudflare KV / D1 绑定。
 * 这里用 EdgeOne Makers Blob（@edgeone/pages-blob）实现一套与 Cloudflare KV 语义
 * 兼容的接口，复用原有基于 KV 的全部业务逻辑（文件记录、设置、会话、索引、分块等）。
 *
 * Blob 没有元数据与过期时间，因此：
 *   - 元数据写入旁路对象 `.meta/<key>`，列表中自动过滤；
 *   - expiration / expirationTtl 记录在旁路对象中，读取时惰性删除。
 *
 * Blob 命名空间默认 `imgbed`，可通过环境变量 img_blob 覆盖。
 */

import { getStore } from '@edgeone/pages-blob';
import { getExpiresAt, buildExpiryMarkerKey } from './fileExpiryHelpers.js';

const META_PREFIX = '.meta/';

function resolveStoreName(env) {
    const name = env && (env.img_blob || env.IMG_BLOB);
    return typeof name === 'string' && name.trim() ? name.trim() : 'imgbed';
}

function toStoreValue(value) {
    if (value === undefined || value === null) return '';
    return value;
}

/**
 * 以 Blob 实现的 KV 兼容存储
 */
class BlobKV {
    constructor(env) {
        this.store = getStore({ name: resolveStoreName(env), consistency: 'strong' });
    }

    metaKey(key) {
        return META_PREFIX + key;
    }

    async readMeta(key) {
        try {
            const value = await this.store.get(this.metaKey(key), { type: 'json', consistency: 'strong' });
            return value || null;
        } catch (err) {
            return null;
        }
    }

    async removeMeta(key) {
        try {
            await this.store.delete(this.metaKey(key));
        } catch (err) {
            // 旁路对象不存在时忽略
        }
    }

    async remove(key) {
        await Promise.all([
            this.store.delete(key).catch(() => undefined),
            this.removeMeta(key),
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

        await this.store.set(key, toStoreValue(value));

        if (metadata !== null || expiresAt !== null) {
            await this.store.setJSON(this.metaKey(key), { metadata, expiresAt });
        } else {
            await this.removeMeta(key);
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
        const value = await this.store.get(key, {
            type: options.type || 'text',
            consistency: 'strong',
        });
        if (value === null || value === undefined) return null;
        return value;
    }

    async getWithMetadata(key, options) {
        options = options || {};
        const meta = await this.getMetaAndCheck(key);
        const value = await this.store.get(key, {
            type: options.type || 'text',
            consistency: 'strong',
        });

        if (value === null || value === undefined) {
            await this.removeMeta(key);
            return { value: null, metadata: null };
        }

        return { value, metadata: meta ? meta.metadata : null };
    }

    async delete(key) {
        await this.remove(key);
    }

    async list(options) {
        options = options || {};
        const prefix = options.prefix || '';

        // Blob 的 list 在默认模式下会自动聚合全部分页，这里一次性取回该前缀下的所有键。
        // 返回 list_complete=true 让调用方的 cursor 循环只执行一次。
        const result = await this.store.list({ prefix, consistency: 'strong' });
        const blobs = result.blobs || [];

        const names = [];
        for (const blob of blobs) {
            if (typeof blob.key !== 'string') continue;
            if (blob.key.startsWith(META_PREFIX)) continue;
            names.push(blob.key);
        }

        const keys = [];
        const batchSize = 20;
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
    return new KVAdapter(new BlobKV(env));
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
