/**
 * EdgeOne Pages 部署生成器
 *
 * 扫描 functions/ 目录（与 Cloudflare Pages Functions 同构），生成 EdgeOne Pages
 * 可直接部署的 cloud-functions/ 目录：
 *   - cloud-functions/_app/          业务代码副本（路由导出改名为 handle*，避免被平台注册为路由）
 *   - cloud-functions/api/           网关，覆盖 /api/*
 *   - cloud-functions/upload/        网关，覆盖 /upload 与 /upload/*
 *   - cloud-functions/file/          网关，覆盖 /file/*
 *   - cloud-functions/random/        网关，覆盖 /random
 *   - cloud-functions/dav/           网关，覆盖 /dav/*
 *
 * 使用方式: node deploy/edgeone/generate.js
 */

import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync } from 'fs';
import { join, relative, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '../..');
const SOURCE_DIR = join(ROOT, 'functions');
const TARGET_DIR = join(ROOT, 'cloud-functions');
const APP_DIR = join(TARGET_DIR, '_app');

// ==================== 扫描源目录 ====================

function hasOnRequestExport(filePath) {
    const content = readFileSync(filePath, 'utf8');
    return /export\s+(async\s+)?function\s+onRequest/m.test(content)
        || /export\s+const\s+onRequest\b/m.test(content);
}

function toUrlPath(filePath) {
    let rel = relative(SOURCE_DIR, filePath).replace(/\\/g, '/').replace(/\.js$/, '');

    if (rel.endsWith('/index')) {
        rel = rel.slice(0, -'/index'.length);
    }

    const isCatchAll = rel.endsWith('/[[path]]');
    if (isCatchAll) {
        rel = rel.slice(0, -'[[path]]'.length);
    }

    return { urlPath: '/' + rel, isCatchAll };
}

function toVarName(relFile) {
    const rel = relFile
        .replace(/\\/g, '/')
        .replace(/\.js$/, '')
        .replace(/\[\[path\]\]/g, 'catchAll')
        .replace(/\/index$/, '_index');

    return 'mod_' + rel
        .split(/[\/\-.]/)
        .map((part, i) => i === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1))
        .join('');
}

function middlewareTags(urlPath) {
    if (urlPath.startsWith('/api/manage')) return ['api', 'manage'];
    if (urlPath.startsWith('/api')) return ['api'];
    if (urlPath.startsWith('/upload')) return ['upload'];
    if (urlPath.startsWith('/file')) return ['file'];
    if (urlPath.startsWith('/random')) return ['random'];
    if (urlPath.startsWith('/dav')) return ['dav'];
    return [];
}

const routes = [];

function scanSource(dir) {
    for (const entry of readdirSync(dir).sort()) {
        const fullPath = join(dir, entry);
        const stat = statSync(fullPath);

        if (stat.isDirectory()) {
            if (entry === 'node_modules' || entry === 'utils') continue;
            scanSource(fullPath);
            continue;
        }

        if (!entry.endsWith('.js') || entry === '_middleware.js') continue;
        if (!hasOnRequestExport(fullPath)) continue;

        const { urlPath, isCatchAll } = toUrlPath(fullPath);
        routes.push({ urlPath, isCatchAll, file: relative(SOURCE_DIR, fullPath) });
    }
}

scanSource(SOURCE_DIR);

// 精确路由在前，catch-all 在后；同类按路径深度降序
routes.sort((a, b) => {
    if (a.isCatchAll !== b.isCatchAll) return a.isCatchAll ? 1 : -1;
    const depthA = a.urlPath.split('/').length;
    const depthB = b.urlPath.split('/').length;
    if (depthA !== depthB) return depthB - depthA;
    return a.urlPath.localeCompare(b.urlPath);
});

// ==================== 复制业务代码 ====================

const RENAME_RULES = [
    [/export\s+(async\s+)?function\s+onRequestGet\b/g, 'export $1function handleGet'],
    [/export\s+(async\s+)?function\s+onRequestPost\b/g, 'export $1function handlePost'],
    [/export\s+(async\s+)?function\s+onRequestPut\b/g, 'export $1function handlePut'],
    [/export\s+(async\s+)?function\s+onRequestPatch\b/g, 'export $1function handlePatch'],
    [/export\s+(async\s+)?function\s+onRequestDelete\b/g, 'export $1function handleDelete'],
    [/export\s+(async\s+)?function\s+onRequestHead\b/g, 'export $1function handleHead'],
    [/export\s+(async\s+)?function\s+onRequestOptions\b/g, 'export $1function handleOptions'],
    [/export\s+(async\s+)?function\s+onRequest\b/g, 'export $1function handle'],
    [/export\s+const\s+onRequestGet\b/g, 'export const handleGet'],
    [/export\s+const\s+onRequestPost\b/g, 'export const handlePost'],
    [/export\s+const\s+onRequest\b/g, 'export const handle'],
];

/**
 * 为相对导入补齐 .js 扩展名：EdgeOne 运行时按原生 ESM 解析，不能依赖打包器的无扩展名解析
 */
function rewriteImportExtensions(content, sourceFile) {
    const sourceDir = dirname(sourceFile);

    return content.replace(/(from\s+['"])(\.[^'"]+)(['"])/g, (match, prefix, spec, suffix) => {
        if (/\.[a-zA-Z0-9]+$/.test(spec)) return match;
        const base = resolve(sourceDir, spec);
        if (existsSync(base + '.js')) return prefix + spec + '.js' + suffix;
        if (existsSync(resolve(base, 'index.js'))) return prefix + spec + '/index.js' + suffix;
        return match;
    });
}

function copySourceTree(src, dest) {
    mkdirSync(dest, { recursive: true });

    for (const entry of readdirSync(src)) {
        const srcPath = join(src, entry);
        const destPath = join(dest, entry);
        const stat = statSync(srcPath);

        if (stat.isDirectory()) {
            if (entry === 'node_modules') continue;
            copySourceTree(srcPath, destPath);
            continue;
        }

        // 中间件由网关实现，不进入产物
        if (entry === '_middleware.js') continue;
        if (relative(SOURCE_DIR, srcPath).replace(/\\/g, '/') === 'utils/middleware.js') continue;

        if (entry.endsWith('.js')) {
            let content = readFileSync(srcPath, 'utf8');
            for (const [pattern, replacement] of RENAME_RULES) {
                content = content.replace(pattern, replacement);
            }
            content = rewriteImportExtensions(content, srcPath);
            writeFileSync(destPath, content);
        } else {
            copyFileSync(srcPath, destPath);
        }
    }
}

rmSync(TARGET_DIR, { recursive: true, force: true });
copySourceTree(SOURCE_DIR, APP_DIR);

// EdgeOne 的数据库适配器：用 Blob 存储模拟 KV 接口
writeFileSync(
    join(APP_DIR, 'utils', 'databaseAdapter.js'),
    readFileSync(join(__dirname, 'databaseAdapter.js'))
);

// ==================== 生成网关 ====================

const GATEWAY_HEADER = `/**
 * EdgeOne Pages Cloud Function 网关（自动生成，请勿手动编辑）
 * 生成命令: node deploy/edgeone/generate.js
 */

import { withProjectHeaders } from '@APP@/utils/projectHeaders.js';
import { checkDatabaseConfig } from '@APP@/utils/databaseAdapter.js';
import { authenticate, AUTH_SCOPE } from '@APP@/utils/auth/authCore.js';
`;

function selectRoutes(prefix) {
    return routes.filter((route) => route.urlPath === prefix || route.urlPath.startsWith(prefix + '/'));
}

function writeGateway(gatewayFile, selected, appImportPrefix) {
    let imports = '';
    let entries = '';

    for (const route of selected) {
        const varName = toVarName(route.file);
        imports += `import * as ${varName} from '${appImportPrefix}/${route.file.replace(/\\/g, '/')}';\n`;
        const tags = JSON.stringify(middlewareTags(route.urlPath));
        if (route.isCatchAll) {
            entries += `    { path: '${route.urlPath}', module: ${varName}, middlewares: ${tags}, catchAll: true },\n`;
        } else {
            entries += `    { path: '${route.urlPath}', module: ${varName}, middlewares: ${tags} },\n`;
        }
    }

    const output = GATEWAY_HEADER.replace(/@APP@/g, appImportPrefix) + `
${imports}

const routes = [
${entries}];

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, PUT, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
};

const DEFAULT_MANAGE_CACHE_CONTROL = 'private, no-store, max-age=0';

function matchRoute(pathname) {
    for (const route of routes) {
        if (route.catchAll) {
            if (pathname.startsWith(route.path)) {
                const rest = pathname.slice(route.path.length);
                const pathParam = rest.split('/').filter(Boolean);
                return { route, params: { path: pathParam } };
            }
        } else if (pathname === route.path || pathname === route.path + '/') {
            return { route, params: {} };
        }
    }
    return null;
}

function handlerFor(mod, method) {
    const upper = String(method || 'GET').toUpperCase();
    const name = 'handle' + upper.charAt(0) + upper.slice(1).toLowerCase();

    if (typeof mod[name] === 'function') return mod[name];
    if (typeof mod.handle === 'function') return mod.handle;
    if (Array.isArray(mod.handle)) return mod.handle[mod.handle.length - 1];
    return null;
}

async function checkDb(context) {
    const config = checkDatabaseConfig(context.env);
    if (!config.configured) {
        return new Response(
            JSON.stringify({
                success: false,
                error: '数据库未配置 / Database not configured',
                message: '请先在项目「KV 存储」中绑定命名空间（变量名默认 img_url，可用 KV_BINDING 修改）。',
            }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
    }
    return context.next();
}

async function corsOptions(context) {
    if (context.request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    return context.next();
}

async function manageCacheError(context) {
    try {
        const response = await context.next();
        if (!response || response.headers.has('Cache-Control')) return response;

        const headers = new Headers(response.headers);
        headers.set('Cache-Control', DEFAULT_MANAGE_CACHE_CONTROL);
        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers,
        });
    } catch (err) {
        return new Response(\`\${err.message}\\n\${err.stack}\`, {
            status: 500,
            headers: { 'Cache-Control': DEFAULT_MANAGE_CACHE_CONTROL },
        });
    }
}

function extractRequiredPermission(pathname) {
    const path = pathname.toLowerCase().replace(/\\/$/, '');
    if (path === '/api/manage/delete' || path.startsWith('/api/manage/delete/')) return 'delete';
    if (path === '/api/manage/list' || path.startsWith('/api/manage/list/') || path === '/api/manage/batch/list') return 'list';
    return 'manage';
}

async function manageAuth(context) {
    if (context.request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const pathname = new URL(context.request.url).pathname;
    const result = await authenticate({
        env: context.env,
        request: context.request,
        requiredPermission: extractRequiredPermission(pathname),
        authScope: AUTH_SCOPE.ADMIN,
    });

    if (!result.authorized) {
        const reason = 'You need to login';
        return new Response(reason, {
            status: 401,
            statusText: 'Unauthorized',
            headers: {
                'Content-Type': 'text/plain;charset=UTF-8',
                'Cache-Control': 'no-store',
                'Content-Length': String(reason.length),
            },
        });
    }

    return context.next();
}

async function executeChain(context, tags, handler) {
    const chain = [];
    for (const tag of tags) {
        if (tag === 'api') chain.push(checkDb);
        if (tag === 'upload') chain.push(checkDb, corsOptions);
        if (tag === 'file' || tag === 'random' || tag === 'dav') chain.push(checkDb);
        if (tag === 'manage') chain.push(manageCacheError, manageAuth);
    }
    chain.push(handler);

    let index = 0;
    context.next = async function () {
        if (index < chain.length) {
            return await chain[index++](context);
        }
        return new Response('Not Found', { status: 404 });
    };

    return await context.next();
}

export async function onRequest(context) {
    const request = context.request;
    const env = context.env || {};
    env.SERVER_RUNTIME = 'pages';

    const url = new URL(request.url);
    const forwardedHost = request.headers.get('x-forwarded-host');
    const host = forwardedHost || request.headers.get('host') || url.host;
    const proto = request.headers.get('x-forwarded-proto') || (url.protocol ? url.protocol.replace(':', '') : 'https');
    let publicBase = '';
    if (typeof env.SITE_ORIGIN === 'string' && env.SITE_ORIGIN.trim()) {
        publicBase = env.SITE_ORIGIN.trim().replace(/\\/+$/, '');
    } else {
        const originHeader = request.headers.get('origin');
        const referer = request.headers.get('referer');
        if (originHeader && /^https?:\\/\\//i.test(originHeader)) {
            publicBase = originHeader.replace(/\\/+$/, '');
        } else if (referer) {
            try {
                publicBase = new URL(referer).origin;
            } catch (err) {
                publicBase = '';
            }
        }
        if (!publicBase) {
            const pagesHost = request.headers.get('eo-pages-host');
            if (pagesHost) {
                publicBase = 'https://' + String(pagesHost).replace(/\\/+$/, '');
            }
        }
    }
    const debugHeaders = [];
    request.headers.forEach(function (value, name) {
        if (/host|forward|origin|referer|domain/i.test(name)) debugHeaders.push(name + '=' + value);
    });
    env.__KV_DEBUG = debugHeaders.join('; ');
    env.__KV_BASE = publicBase || (proto + '://' + host);
    const matched = matchRoute(url.pathname);
    if (!matched) {
        return withProjectHeaders(new Response('Not Found', { status: 404 }));
    }

    const waitUntil = typeof context.waitUntil === 'function'
        ? context.waitUntil.bind(context)
        : (promise) => {
            if (promise && typeof promise.catch === 'function') promise.catch((err) => console.error(err));
        };

    const requestContext = {
        request,
        env,
        params: matched.params,
        data: { serverRuntime: 'pages' },
        waitUntil,
        next: null,
    };

    const handler = handlerFor(matched.route.module, request.method);
    if (!handler) {
        return withProjectHeaders(new Response('Method Not Allowed', { status: 405 }));
    }

    try {
        const response = await executeChain(requestContext, matched.route.middlewares, handler);
        return withProjectHeaders(response || new Response(null, { status: 204 }));
    } catch (err) {
        console.error('EdgeOne function error:', err);
        return withProjectHeaders(new Response(String((err && err.stack) || err), {
            status: 500,
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        }));
    }
}
`;

    mkdirSync(dirname(gatewayFile), { recursive: true });
    writeFileSync(gatewayFile, output);
}

// /api
writeGateway(join(TARGET_DIR, 'api', '[[default]].js'), selectRoutes('/api'), '../_app');

// /upload
const uploadRoutes = selectRoutes('/upload');
writeGateway(join(TARGET_DIR, 'upload', '[[default]].js'), uploadRoutes, '../_app');
writeGateway(join(TARGET_DIR, 'upload', 'index.js'), uploadRoutes, '../_app');

// /file
writeGateway(join(TARGET_DIR, 'file', '[[default]].js'), selectRoutes('/file'), '../_app');

// /random
writeGateway(join(TARGET_DIR, 'random', 'index.js'), selectRoutes('/random'), '../_app');

// /dav
writeGateway(join(TARGET_DIR, 'dav', '[[default]].js'), selectRoutes('/dav'), '../_app');

console.log(`[edgeone] 已生成 ${relative(ROOT, TARGET_DIR)}，路由数: ${routes.length}`);
