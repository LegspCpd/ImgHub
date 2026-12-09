# ImgBed · EdgeOne Pages 版

前后端同仓库的图床 / 文件管理项目：后端为 CloudFlare-ImgBed 的 EdgeOne 移植，前端为 Sanyue-ImgHub，源码位于 `frontend/`。功能和界面保持原版，仅做平台适配。

- 仓库：`https://github.com/LegspCpd/ImgHub`
- 部署分支：`master`（唯一分支）
- 部署平台：EdgeOne Pages（Makers），国内站与国际站配置一致

## 一、EdgeOne 构建配置（控制台直接填这些）

| 配置项 | 值 |
| --- | --- |
| 安装命令 | `npm install --workspace=@cloudflare-imgbed/common --workspace=@cloudflare-imgbed/edgeone --no-audit --no-fund && npm install --prefix frontend --no-audit --no-fund` |
| 构建命令 | `node deploy/edgeone/generate.js && npm --prefix frontend run build` |
| 输出目录 | `./frontend/dist` |
| Node 版本 | `22.11.0` |
| 函数目录 | `cloud-functions/`（构建命令自动生成，无需手填） |
| 函数最长执行时间 | `120` 秒 |

仓库根目录已提交 `edgeone.json`，内容与上表一致，平台读取时无需重复填写：

```json
{
  "installCommand": "npm install --workspace=@cloudflare-imgbed/common --workspace=@cloudflare-imgbed/edgeone --no-audit --no-fund && npm install --prefix frontend --no-audit --no-fund",
  "buildCommand": "node deploy/edgeone/generate.js && npm --prefix frontend run build",
  "outputDirectory": "./frontend/dist",
  "nodeVersion": "22.11.0",
  "rewrites": [{ "source": "/*", "destination": "/index.html" }],
  "cloudFunctions": { "nodejs": { "maxDuration": 120 } }
}
```

构建过程：安装依赖 → `deploy/edgeone/generate.js` 扫描 `functions/` 生成 `cloud-functions/` 网关 → 前端 `vue-cli-service build` 产出 `frontend/dist` → 平台将静态产物与 `cloud-functions/` 一起发布。

## 二、环境变量与存储

在 EdgeOne 项目的「环境变量」中配置，构建与运行时都会注入。

### 存储（无需手动创建）

EdgeOne Makers Blob 的命名空间由 SDK 首次调用时**自动创建**，控制台只能只读浏览，不需要也无法手动建库。

| 变量 | 说明 |
| --- | --- |
| `img_blob` | 可选。Blob 命名空间名；不填时默认 `imgbed`，首次读写时平台自动创建该命名空间 |

EdgeOne 没有 Cloudflare KV / D1，项目用 Blob 以 KV 语义存储：业务键原样保存，元数据旁路写入 `.meta/<key>`（含 TTL，读取时惰性删除）。适配器统一使用强一致读取（`consistency: "strong"`），避免写入后短暂读到旧值。图片文件本体不存 Blob，由下面的存储渠道保存。

参考：https://makers.edgeone.link/document/blob-storage

### 建议设置（不设则使用默认值或后台界面里的配置）

| 变量 | 说明 |
| --- | --- |
| `BASIC_USER` | 管理员用户名，首次初始化使用，也可在后台修改 |
| `BASIC_PASS` | 管理员密码 |
| `AUTH_CODE` | 管理面板的鉴权码 |
| `RESET_KEY` | 重置鉴权参数时的校验密钥 |
| `AI_CONFIG_SECRET` | 至少 32 个字符，用于加密保存 AI 相关凭据；不设置则无法在后台保存 AI 凭据 |
| `USER_CONFIG` | JSON 字符串，用于预置前端页面配置项（后台也可改） |

### 存储渠道（可选，后台「存储设置」也能配）

不配置环境变量时，直接在后台填写同样生效。

| 渠道 | 变量 |
| --- | --- |
| Telegram | `TG_BOT_TOKEN`、`TG_CHAT_ID`、`TG_PROXY_URL` |
| Discord | `DISCORD_BOT_TOKEN`、`DISCORD_CHANNEL_ID`、`DISCORD_PROXY_URL`、`DISCORD_IS_NITRO` |
| HuggingFace | `HF_TOKEN`、`HF_REPO`、`HF_PRIVATE` |
| S3 兼容 | `S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`、`S3_REGION`、`S3_BUCKET_NAME`、`S3_ENDPOINT`、`S3_PATH_STYLE`、`S3_CDN_DOMAIN`、`S3_USER_AGENT` |
| WebDAV | `WEBDAV_BASE_URL`、`WEBDAV_USERNAME`、`WEBDAV_PASSWORD`、`WEBDAV_PUBLIC_URL`、`WEBDAV_HEADERS`、`WEBDAV_CREATE_DIRECTORY` |

### 其他可选

`EXPIRY_CLEANUP_SUBREQUESTS`（过期清理并发数）、`disable_telemetry`、`AllowRandom`（随机图 API，也可在后台开关）、`sampleRate`（日志采样率）、`dev_mode`、`ALLOWED_DOMAINS` / `WhiteList_Mode`（域名白名单）、`ModerateContentApiKey`（内容审核）、`CF_ZONE_ID` / `CF_EMAIL` / `CF_API_KEY`（Cloudflare 缓存清理，可选）、`R2PublicUrl`（仅 R2 渠道，EdgeOne 不可用）、`AI_ALLOW_PRIVATE_ENDPOINTS`。

### 不需要设置

`img_url`（Cloudflare KV）、`img_d1`（D1）、`img_r2`（R2 绑定）：EdgeOne 上不使用，数据库固定走 Blob。

## 三、图片存储渠道

后台「存储设置」中配置，多选其一或混用：

- Telegram（Bot Token + Chat ID）
- Discord（Bot Token + Channel ID）
- HuggingFace（仓库 + Token）
- S3 兼容存储（Endpoint / Bucket / AK / SK）
- WebDAV（地址 / 用户名 / 密码）

R2、D1 相关能力在 EdgeOne 不可用。

## 四、平台限制

- Cloud Functions 请求体 / 响应体上限 6MB：前端上传按 4MB 分块（改动仅此一处，界面不变）
- `/file` 代理超过 6MB 的文件会失败
- WebDAV 的 `PROPFIND` 等非常规方法依赖平台支持情况
- Edge Functions 请求体仅 1MB，本项目不使用 Edge Functions

## 五、适配实现

| 文件 / 目录 | 作用 |
| --- | --- |
| `deploy/edgeone/generate.js` | 构建时把 `functions/` 复制为 `cloud-functions/_app/`（重命名导出避免被注册成路由），按前缀生成 `api`、`upload`、`file`、`random`、`dav` 五个网关，并在网关内复刻原 `_middleware.js` 的鉴权、缓存头、CORS、数据库检查链路 |
| `deploy/edgeone/databaseAdapter.js` | Blob 版数据库适配器，保持原 `KVAdapter` 接口（`put/get/getWithMetadata/delete/list`、settings、index） |
| `cloud-functions/` | 生成产物，随仓库提交，构建时重新生成 |
| `deploy/profiles/edgeone/package.json` | 依赖 `@edgeone/pages-blob@0.0.21` |
| `functions/upload/uploadTools.js` | 取客户端 IP 优先读 `eo-connecting-ip`，回退 `cf-connecting-ip` 等头部 |
| `frontend/src/components/upload/UploadForm.vue` | 分块阈值统一为 4MB（原 20MB / 9MB / 16MB），其余逻辑与 UI 未改 |
| `.github/workflows/edgeone-check.yml` | push `master` 或手动触发，只做安装 + 生成 + 构建校验，不部署、不使用 Pages |
| 已删除 | 旧 `frontend-dist/` 预构建产物；`deploy-worker.yml`、`docker-publish.yml`、`publish-package.yml`、`sync-release.yml`、`sync-upstream.yml`、`regression.yml` |

## 六、构建校验

GitHub Actions 只验证能否构建，不做任何部署：

```bash
npm install --workspace=@cloudflare-imgbed/common --workspace=@cloudflare-imgbed/edgeone --no-audit --no-fund
npm install --prefix frontend --no-audit --no-fund
node deploy/edgeone/generate.js
npm --prefix frontend run build
```

仅重新生成 EdgeOne 函数产物（无需安装依赖）：

```bash
node deploy/edgeone/generate.js
```

## 七、目录结构

```
.
├─ functions/             后端源码（Cloudflare Pages Functions 形式，未改写）
├─ cloud-functions/       构建生成的 EdgeOne Cloud Functions
│  ├─ _app/               业务代码副本（导出已改名，不会注册为路由）
│  ├─ api/[[default]].js  /api/* 网关
│  ├─ upload/[[default]].js
│  ├─ file/[[default]].js
│  ├─ random/index.js
│  └─ dav/[[default]].js
├─ frontend/              前端源码（Sanyue-ImgHub）
│  └─ dist/               前端构建产物（输出目录）
├─ deploy/edgeone/        EdgeOne 生成器与 Blob 适配器
├─ deploy/profiles/       构建依赖（common、edgeone）
├─ edgeone.json           平台构建配置
└─ .github/workflows/     构建校验（不部署）
```

## 八、来源与许可

后端基于 [CloudFlare-ImgBed](https://github.com/MarSeventh/CloudFlare-ImgBed)，前端基于 [Sanyue-ImgHub](https://github.com/MarSeventh/Sanyue-ImgHub)，遵循原项目 LICENSE。
