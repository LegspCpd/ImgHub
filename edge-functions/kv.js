/**
 * EdgeOne KV 访问层（Edge Function）
 *
 * EdgeOne Makers 的 KV 只能在 Edge Functions 中使用（官方文档：https://makers.edgeone.link/document/kv-storage），
 * 而本项目的上传、文件代理需要 Cloud Functions 的 6MB 请求体，Cloud Functions 拿不到 KV 绑定。
 * 因此由这个 Edge Function 以 POST /kv 代理 KV 读写，Cloud Functions 通过它访问同一个 KV 命名空间。
 *
 * 配置：
 *   KV 命名空间绑定到项目（变量名默认 img_url，可用 KV_BINDING 指定）
 *   访问口令：KV_BRIDGE_TOKEN；未设置时回退使用 BASIC_PASS，再回退 AUTH_CODE；都没有则拒绝服务
 *
 * 物理键规则（EdgeOne KV 的 key 仅允许字母、数字、下划线）：
 *   业务键        -> hex(业务键)
 *   元数据旁路键  -> "m_" + hex(业务键)，值为 { metadata, expiresAt }
 */

const TOKEN_HEADER = 'x-kv-token';
const META_PREFIX = 'm_';

function resolveToken(env) {
    const explicit = typeof env.KV_BRIDGE_TOKEN === 'string' ? env.KV_BRIDGE_TOKEN.trim() : '';
    if (explicit) return explicit;
    const pass = typeof env.BASIC_PASS === 'string' ? env.BASIC_PASS : '';
    if (pass) return 'basic:' + pass;
    const code = typeof env.AUTH_CODE === 'string' ? env.AUTH_CODE : '';
    if (code) return 'auth:' + code;
    return '';
}

function looksLikeKV(value) {
    return !!value
        && typeof value.get === 'function'
        && typeof value.put === 'function'
        && typeof value.delete === 'function'
        && typeof value.list === 'function';
}

/**
 * Edge Functions 中绑定通常以同名全局变量注入（文档示例为 my_kv.get(...)），
 * 这里同时兼容 env 与 globalThis，并支持变量名与默认值不一致的情况。
 */
function resolveBinding(env) {
    const preferred = typeof env.KV_BINDING === 'string' && env.KV_BINDING.trim()
        ? env.KV_BINDING.trim()
        : 'img_url';

    if (looksLikeKV(env[preferred])) return env[preferred];
    if (typeof globalThis !== 'undefined' && looksLikeKV(globalThis[preferred])) return globalThis[preferred];

    for (const key of Object.keys(env)) {
        if (looksLikeKV(env[key])) return env[key];
    }
    if (typeof globalThis !== 'undefined') {
        for (const key of Object.keys(globalThis)) {
            if (looksLikeKV(globalThis[key])) return globalThis[key];
        }
    }
    return null;
}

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

function json(data, status) {
    return new Response(JSON.stringify(data), {
        status: status || 200,
        headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store' },
    });
}

function fail(status, message) {
    return json({ error: message }, status);
}

async function readMeta(kv, key) {
    const raw = await kv.get(metaKey(key));
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch (err) {
        return null;
    }
}

// EdgeOne KV 删除不存在的 key 会抛 system_error_111，这里统一忽略
async function safeDelete(kv, key) {
    try {
        await kv.delete(key);
    } catch (err) {
        // key 不存在时忽略
    }
}

async function removeKey(kv, key) {
    await safeDelete(kv, hexEncode(key));
    await safeDelete(kv, metaKey(key));
}

async function handleGet(kv, body) {
    const key = body.key;
    const value = await kv.get(hexEncode(key));
    if (value === null || value === undefined) {
        await safeDelete(kv, metaKey(key));
        return json({ value: null, metadata: null });
    }

    const meta = await readMeta(kv, key);
    if (meta && meta.expiresAt && meta.expiresAt <= Date.now()) {
        await removeKey(kv, key);
        return json({ value: null, metadata: null });
    }

    return json({ value, metadata: meta ? meta.metadata : null });
}

async function handlePut(kv, body) {
    const key = body.key;
    const value = body.value === undefined || body.value === null ? '' : String(body.value);
    await kv.put(hexEncode(key), value);

    if (body.metadata !== undefined || body.expiresAt !== undefined) {
        const meta = {
            metadata: body.metadata === undefined ? null : body.metadata,
            expiresAt: body.expiresAt === undefined ? null : body.expiresAt,
        };
        await kv.put(metaKey(key), JSON.stringify(meta));
    } else {
        await safeDelete(kv, metaKey(key));
    }

    return json({ ok: true });
}

async function handleDelete(kv, body) {
    await removeKey(kv, body.key);
    return json({ ok: true });
}

async function handleList(kv, body) {
    const prefix = body.prefix || '';
    const physicalPrefix = hexEncode(prefix);
    const names = [];

    let cursor;
    for (;;) {
        const options = { prefix: physicalPrefix, limit: 256 };
        if (cursor) options.cursor = cursor;
        const page = await kv.list(options);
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
        const metas = await Promise.all(batch.map((name) => readMeta(kv, name)));
        for (let j = 0; j < batch.length; j++) {
            const name = batch[j];
            const meta = metas[j];
            if (meta && meta.expiresAt && meta.expiresAt <= Date.now()) {
                await removeKey(kv, name);
                continue;
            }
            keys.push({ name, metadata: meta ? meta.metadata : null });
        }
    }

    return json({ keys, complete: true });
}

async function handle(context) {
    const request = context.request;
    const env = context.env || {};

    if (request.method !== 'POST') {
        return fail(405, 'Method Not Allowed');
    }

    const token = resolveToken(env);
    if (!token) {
        return fail(503, 'KV bridge is not configured: set KV_BRIDGE_TOKEN or BASIC_PASS');
    }
    if (request.headers.get(TOKEN_HEADER) !== token) {
        return fail(401, 'Unauthorized');
    }

    const kv = resolveBinding(env);
    if (!kv) {
        return fail(503, 'KV binding not found: bind a KV namespace to this project (variable name img_url by default)');
    }

    let body;
    try {
        body = await request.json();
    } catch (err) {
        return fail(400, 'Invalid JSON');
    }

    try {
        switch (body && body.op) {
            case 'get':
                return await handleGet(kv, body);
            case 'put':
                return await handlePut(kv, body);
            case 'delete':
                return await handleDelete(kv, body);
            case 'list':
                return await handleList(kv, body);
            default:
                return fail(400, 'Unknown op');
        }
    } catch (err) {
        return fail(500, String((err && err.message) || err));
    }
}

export function onRequest(context) {
    return handle(context);
}

export default handle;
