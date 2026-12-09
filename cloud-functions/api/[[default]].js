/**
 * EdgeOne Pages Cloud Function 网关（自动生成，请勿手动编辑）
 * 生成命令: node deploy/edgeone/generate.js
 */

import { withProjectHeaders } from '../_app/utils/projectHeaders.js';
import { checkDatabaseConfig } from '../_app/utils/databaseAdapter.js';
import { authenticate, AUTH_SCOPE } from '../_app/utils/auth/authCore.js';

import * as mod_apiManageBatchIndexChunk from '../_app/api/manage/batch/index/chunk.js';
import * as mod_apiManageBatchIndexConfig from '../_app/api/manage/batch/index/config.js';
import * as mod_apiManageBatchIndexFinalize from '../_app/api/manage/batch/index/finalize.js';
import * as mod_apiManageBatchRestoreChunk from '../_app/api/manage/batch/restore/chunk.js';
import * as mod_apiManageAiTags from '../_app/api/manage/ai/tags.js';
import * as mod_apiManageAiTest from '../_app/api/manage/ai/test.js';
import * as mod_apiManageBatchList from '../_app/api/manage/batch/list.js';
import * as mod_apiManageBatchSettings from '../_app/api/manage/batch/settings.js';
import * as mod_apiManageCusConfigBlockip from '../_app/api/manage/cusConfig/blockip.js';
import * as mod_apiManageCusConfigBlockipList from '../_app/api/manage/cusConfig/blockipList.js';
import * as mod_apiManageCusConfigFiles from '../_app/api/manage/cusConfig/files.js';
import * as mod_apiManageCusConfigList from '../_app/api/manage/cusConfig/list.js';
import * as mod_apiManageCusConfigWhiteip from '../_app/api/manage/cusConfig/whiteip.js';
import * as mod_apiManageDedupScan from '../_app/api/manage/dedup/scan.js';
import * as mod_apiManageDeleteBatch from '../_app/api/manage/delete/batch.js';
import * as mod_apiManageSysConfigAi from '../_app/api/manage/sysConfig/ai.js';
import * as mod_apiManageSysConfigOthers from '../_app/api/manage/sysConfig/others.js';
import * as mod_apiManageSysConfigPage from '../_app/api/manage/sysConfig/page.js';
import * as mod_apiManageSysConfigSecurity from '../_app/api/manage/sysConfig/security.js';
import * as mod_apiManageSysConfigUpload from '../_app/api/manage/sysConfig/upload.js';
import * as mod_apiManageTagsApply from '../_app/api/manage/tags/apply.js';
import * as mod_apiManageTagsAutocomplete from '../_app/api/manage/tags/autocomplete.js';
import * as mod_apiManageTagsBatch from '../_app/api/manage/tags/batch.js';
import * as mod_apiAuthAdminLogin from '../_app/api/auth/adminLogin.js';
import * as mod_apiAuthLogin from '../_app/api/auth/login.js';
import * as mod_apiAuthLogout from '../_app/api/auth/logout.js';
import * as mod_apiAuthResetAuth from '../_app/api/auth/resetAuth.js';
import * as mod_apiAuthSessionCheck from '../_app/api/auth/sessionCheck.js';
import * as mod_apiBingWallpaper_index from '../_app/api/bing/wallpaper/index.js';
import * as mod_apiManageApiTokens from '../_app/api/manage/apiTokens.js';
import * as mod_apiManageExpiry from '../_app/api/manage/expiry.js';
import * as mod_apiManageList from '../_app/api/manage/list.js';
import * as mod_apiManageQuota from '../_app/api/manage/quota.js';
import * as mod_apiPublicList from '../_app/api/public/list.js';
import * as mod_apiChannels from '../_app/api/channels.js';
import * as mod_apiDirectoryTree from '../_app/api/directoryTree.js';
import * as mod_apiFetchRes from '../_app/api/fetchRes.js';
import * as mod_apiUserConfig from '../_app/api/userConfig.js';
import * as mod_apiManageBlockCatchAll from '../_app/api/manage/block/[[path]].js';
import * as mod_apiManageDeleteCatchAll from '../_app/api/manage/delete/[[path]].js';
import * as mod_apiManageMetadataCatchAll from '../_app/api/manage/metadata/[[path]].js';
import * as mod_apiManageMoveCatchAll from '../_app/api/manage/move/[[path]].js';
import * as mod_apiManageRenameCatchAll from '../_app/api/manage/rename/[[path]].js';
import * as mod_apiManageTagsCatchAll from '../_app/api/manage/tags/[[path]].js';
import * as mod_apiManageWhiteCatchAll from '../_app/api/manage/white/[[path]].js';


const routes = [
    { path: '/api/manage/batch/index/chunk', module: mod_apiManageBatchIndexChunk, middlewares: ["api","manage"] },
    { path: '/api/manage/batch/index/config', module: mod_apiManageBatchIndexConfig, middlewares: ["api","manage"] },
    { path: '/api/manage/batch/index/finalize', module: mod_apiManageBatchIndexFinalize, middlewares: ["api","manage"] },
    { path: '/api/manage/batch/restore/chunk', module: mod_apiManageBatchRestoreChunk, middlewares: ["api","manage"] },
    { path: '/api/manage/ai/tags', module: mod_apiManageAiTags, middlewares: ["api","manage"] },
    { path: '/api/manage/ai/test', module: mod_apiManageAiTest, middlewares: ["api","manage"] },
    { path: '/api/manage/batch/list', module: mod_apiManageBatchList, middlewares: ["api","manage"] },
    { path: '/api/manage/batch/settings', module: mod_apiManageBatchSettings, middlewares: ["api","manage"] },
    { path: '/api/manage/cusConfig/blockip', module: mod_apiManageCusConfigBlockip, middlewares: ["api","manage"] },
    { path: '/api/manage/cusConfig/blockipList', module: mod_apiManageCusConfigBlockipList, middlewares: ["api","manage"] },
    { path: '/api/manage/cusConfig/files', module: mod_apiManageCusConfigFiles, middlewares: ["api","manage"] },
    { path: '/api/manage/cusConfig/list', module: mod_apiManageCusConfigList, middlewares: ["api","manage"] },
    { path: '/api/manage/cusConfig/whiteip', module: mod_apiManageCusConfigWhiteip, middlewares: ["api","manage"] },
    { path: '/api/manage/dedup/scan', module: mod_apiManageDedupScan, middlewares: ["api","manage"] },
    { path: '/api/manage/delete/batch', module: mod_apiManageDeleteBatch, middlewares: ["api","manage"] },
    { path: '/api/manage/sysConfig/ai', module: mod_apiManageSysConfigAi, middlewares: ["api","manage"] },
    { path: '/api/manage/sysConfig/others', module: mod_apiManageSysConfigOthers, middlewares: ["api","manage"] },
    { path: '/api/manage/sysConfig/page', module: mod_apiManageSysConfigPage, middlewares: ["api","manage"] },
    { path: '/api/manage/sysConfig/security', module: mod_apiManageSysConfigSecurity, middlewares: ["api","manage"] },
    { path: '/api/manage/sysConfig/upload', module: mod_apiManageSysConfigUpload, middlewares: ["api","manage"] },
    { path: '/api/manage/tags/apply', module: mod_apiManageTagsApply, middlewares: ["api","manage"] },
    { path: '/api/manage/tags/autocomplete', module: mod_apiManageTagsAutocomplete, middlewares: ["api","manage"] },
    { path: '/api/manage/tags/batch', module: mod_apiManageTagsBatch, middlewares: ["api","manage"] },
    { path: '/api/auth/adminLogin', module: mod_apiAuthAdminLogin, middlewares: ["api"] },
    { path: '/api/auth/login', module: mod_apiAuthLogin, middlewares: ["api"] },
    { path: '/api/auth/logout', module: mod_apiAuthLogout, middlewares: ["api"] },
    { path: '/api/auth/resetAuth', module: mod_apiAuthResetAuth, middlewares: ["api"] },
    { path: '/api/auth/sessionCheck', module: mod_apiAuthSessionCheck, middlewares: ["api"] },
    { path: '/api/bing/wallpaper', module: mod_apiBingWallpaper_index, middlewares: ["api"] },
    { path: '/api/manage/apiTokens', module: mod_apiManageApiTokens, middlewares: ["api","manage"] },
    { path: '/api/manage/expiry', module: mod_apiManageExpiry, middlewares: ["api","manage"] },
    { path: '/api/manage/list', module: mod_apiManageList, middlewares: ["api","manage"] },
    { path: '/api/manage/quota', module: mod_apiManageQuota, middlewares: ["api","manage"] },
    { path: '/api/public/list', module: mod_apiPublicList, middlewares: ["api"] },
    { path: '/api/channels', module: mod_apiChannels, middlewares: ["api"] },
    { path: '/api/directoryTree', module: mod_apiDirectoryTree, middlewares: ["api"] },
    { path: '/api/fetchRes', module: mod_apiFetchRes, middlewares: ["api"] },
    { path: '/api/userConfig', module: mod_apiUserConfig, middlewares: ["api"] },
    { path: '/api/manage/block/', module: mod_apiManageBlockCatchAll, middlewares: ["api","manage"], catchAll: true },
    { path: '/api/manage/delete/', module: mod_apiManageDeleteCatchAll, middlewares: ["api","manage"], catchAll: true },
    { path: '/api/manage/metadata/', module: mod_apiManageMetadataCatchAll, middlewares: ["api","manage"], catchAll: true },
    { path: '/api/manage/move/', module: mod_apiManageMoveCatchAll, middlewares: ["api","manage"], catchAll: true },
    { path: '/api/manage/rename/', module: mod_apiManageRenameCatchAll, middlewares: ["api","manage"], catchAll: true },
    { path: '/api/manage/tags/', module: mod_apiManageTagsCatchAll, middlewares: ["api","manage"], catchAll: true },
    { path: '/api/manage/white/', module: mod_apiManageWhiteCatchAll, middlewares: ["api","manage"], catchAll: true },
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
