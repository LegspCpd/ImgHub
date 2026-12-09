/**
 * EdgeOne Pages Cloud Function 网关（自动生成，请勿手动编辑）
 * 生成命令: node deploy/edgeone/generate.js
 */

import { withProjectHeaders } from '../_app/utils/projectHeaders.js';
import { checkDatabaseConfig } from '../_app/utils/databaseAdapter.js';
import { authenticate, AUTH_SCOPE } from '../_app/utils/auth/authCore.js';

import * as mod_uploadHuggingfaceCommitUpload from '../_app/upload/huggingface/commitUpload.js';
import * as mod_uploadHuggingfaceCompleteMultipart from '../_app/upload/huggingface/completeMultipart.js';
import * as mod_uploadHuggingfaceGetUploadUrl from '../_app/upload/huggingface/getUploadUrl.js';
import * as mod_upload_index from '../_app/upload/index.js';


const routes = [
    { path: '/upload/huggingface/commitUpload', module: mod_uploadHuggingfaceCommitUpload, middlewares: ["upload"] },
    { path: '/upload/huggingface/completeMultipart', module: mod_uploadHuggingfaceCompleteMultipart, middlewares: ["upload"] },
    { path: '/upload/huggingface/getUploadUrl', module: mod_uploadHuggingfaceGetUploadUrl, middlewares: ["upload"] },
    { path: '/upload', module: mod_upload_index, middlewares: ["upload"] },
];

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
        return new Response(`${err.message}\n${err.stack}`, {
            status: 500,
            headers: { 'Cache-Control': DEFAULT_MANAGE_CACHE_CONTROL },
        });
    }
}

function extractRequiredPermission(pathname) {
    const path = pathname.toLowerCase().replace(/\/$/, '');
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
        publicBase = env.SITE_ORIGIN.trim().replace(/\/+$/, '');
    } else {
        const originHeader = request.headers.get('origin');
        const referer = request.headers.get('referer');
        if (originHeader && /^https?:\/\//i.test(originHeader)) {
            publicBase = originHeader.replace(/\/+$/, '');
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
                publicBase = 'https://' + String(pagesHost).replace(/\/+$/, '');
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
