# ImgBed · EdgeOne Pages 版

前后端同仓库的图床 / 文件管理项目：后端为 CloudFlare-ImgBed 的 EdgeOne 移植，前端为 Sanyue-ImgHub，源码位于 `frontend/`。功能和界面保持原版，仅做平台适配。

- 仓库：`https://github.com/LegspCpd/ImgHub`
- 部署分支：`master`（唯一分支）
- 部署平台：EdgeOne Pages（Makers），国内站与国际站配置一致

## 一、EdgeOne 构建配置（控制台直接填这些）

| 配置项 | 值 |
| --- | --- |
| 安装命令 | `npm install --workspace=@cloudflare-imgbed/common --no-audit --no-fund && npm install --prefix frontend --no-audit --no-fund` |
| 构建命令 | `node deploy/edgeone/generate.js && npm --prefix frontend run build` |
| 输出目录 | `./frontend/dist` |
| Node 版本 | `22.11.0` |
| 函数目录 | `cloud-functions/`（构建命令自动生成，无需手填） |
| 函数最长执行时间 | `120` 秒 |

仓库根目录已提交 `edgeone.json`，内容与上表一致，平台读取时无需重复填写：

```json
{
  "installCommand": "npm install --workspace=@cloudflare-imgbed/common --no-audit --no-fund && npm install --prefix frontend --no-audit --no-fund",
  "buildCommand": "node deploy/edgeone/generate.js && npm --prefix frontend run build",
  "outputDirectory": "./frontend/dist",
  "nodeVersion": "22.11.0",
  "rewrites": [{ "source": "/*", "destination": "/index.html" }],
  "cloudFunctions": { "nodejs": { "maxDuration": 120 } }
}
```

构建过程：安装依赖 → `deploy/edgeone/generate.js` 扫描 `functions/` 生成 `cloud-functions/` 网关 → 前端 `vue-cli-service build` 产出 `frontend/dist` → 平台将静态产物与 `cloud-functions/` 一起发布。

## 二、KV 命名空间绑定与环境变量

### KV 命名空间（必须绑定，不属于环境变量）

业务数据（文件记录、设置、会话、索引、分块）全部存放在 EdgeOne KV。绑定在项目的 KV 页面完成，不是在环境变量里添加：

1. 控制台「存储 - KV」→ 申请开通账户
2. 在 KV 命名空间列表创建命名空间（账户容量 1GB）
3. 回到项目 → 左侧「KV」→ 点「绑定命名空间」，弹窗里：
   - 变量名称：填 `img_url`
   - 命名空间：下拉选择刚创建的命名空间
   - 点「确定」

官方文档明确 KV「当前仅支持在 Edge Functions 中使用」（https://makers.edgeone.link/document/kv-storage），Cloud Functions 的运行时环境里拿不到这个绑定。因此仓库里有一个 Edge Function `edge-functions/kv.js`，对外提供 `POST /kv`，Cloud Functions 通过它访问同一个 KV 命名空间；代码仍然使用你绑定的那个命名空间，不需要另建存储。

变量名称默认 `img_url`。填了别的名字时，设置环境变量 `KV_BINDING=你填的名字` 即可，Edge Function 会按这个名字找绑定。

访问口令：优先读 `KV_BRIDGE_TOKEN`；没设置时回退 `BASIC_PASS`，再回退 `AUTH_CODE`。两者都没有则 `/kv` 拒绝请求。

存储规则：EdgeOne KV 的 key 只允许字母、数字、下划线，因此业务键统一十六进制编码后写入；元数据旁路键为 `m_` + 编码后的键（含 TTL，读取时惰性删除）。业务键原始长度不超过 250 字节（编码后仍需 ≤512 字节），单值上限 25MB。

一致性：KV 为最终一致，其他边缘节点最长 60 秒才能读到最新写入。参考：https://makers.edgeone.link/document/kv-storage

图片文件本体不存 KV，由下面的存储渠道保存。

### 建议设置的环境变量

以下才是项目「环境变量」中添加的内容，不设则使用默认值或后台界面里的配置：

| 变量 | 说明 |
| --- | --- |
| `BASIC_USER` | 管理员用户名，首次初始化使用，也可在后台修改 |
| `BASIC_PASS` | 管理员密码 |
| `AUTH_CODE` | 用户端访问认证码（首页登录框输入的认证码） |
| `KV_BRIDGE_TOKEN` | 可选，`/kv` 访问口令；不设则回退 `BASIC_PASS`，再回退 `AUTH_CODE` |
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

`img_blob`（Blob 存储）：本项目不使用 Blob。`img_d1`（D1）、`img_r2`（R2 绑定）：EdgeOne 上不可用。`img_url` 是 KV 绑定变量名，在项目「KV 存储」中绑定命名空间时填写（Edge Function 使用）。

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
- KV 为最终一致（其他节点最长 60 秒延迟），账户容量 1GB、单值 25MB

## 五、适配实现

| 文件 / 目录 | 作用 |
| --- | --- |
| `deploy/edgeone/generate.js` | 构建时把 `functions/` 复制为 `cloud-functions/_app/`（重命名导出避免被注册成路由），按前缀生成 `api`、`upload`、`file`、`random`、`dav` 五个网关，并在网关内复刻原 `_middleware.js` 的鉴权、缓存头、CORS、数据库检查链路 |
| `deploy/edgeone/databaseAdapter.js` | KV 数据库适配器：通过 `POST /kv` 访问项目绑定的 KV 命名空间（默认绑定名 `img_url`，可用 `KV_BINDING` 指定），保持原 `KVAdapter` 接口（`put/get/getWithMetadata/delete/list`、settings、index）；业务键十六进制编码，元数据与 TTL 存 `m_` 旁路键 |
| `edge-functions/kv.js` | Edge Function `POST /kv`：KV 只能在 Edge Functions 使用，这个函数代理 get / put / delete / list，Cloud Functions 通过它读写同一个命名空间；口令优先 `KV_BRIDGE_TOKEN`，回退 `BASIC_PASS` / `AUTH_CODE` |
| `cloud-functions/` | 生成产物，随仓库提交，构建时重新生成 |
| `functions/upload/uploadTools.js` | 取客户端 IP 优先读 `eo-connecting-ip`，回退 `cf-connecting-ip` 等头部 |
| `frontend/src/components/upload/UploadForm.vue` | 分块阈值统一为 4MB（原 20MB / 9MB / 16MB），其余逻辑与 UI 未改 |
| `.github/workflows/edgeone-check.yml` | push `master` 或手动触发，只做安装 + 生成 + 构建校验，不部署、不使用 Pages |
| 已删除 | 旧 `frontend-dist/` 预构建产物；Docker 部署文件 `Dockerfile`、`docker-compose.yml`、`.dockerignore` 与脚本 `start:docker`、`ci-test:docker`；`deploy-worker.yml`、`docker-publish.yml`、`publish-package.yml`、`sync-release.yml`、`sync-upstream.yml`、`regression.yml` |

## 六、构建校验

GitHub Actions 只验证能否构建，不做任何部署：

```bash
npm install --workspace=@cloudflare-imgbed/common --no-audit --no-fund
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
├─ edge-functions/        Edge Function：/kv 代理绑定的 KV 命名空间
├─ frontend/              前端源码（Sanyue-ImgHub）
│  └─ dist/               前端构建产物（输出目录）
├─ deploy/edgeone/        EdgeOne 生成器与 KV 适配器
├─ deploy/profiles/       构建依赖（common）
├─ edgeone.json           平台构建配置
└─ .github/workflows/     构建校验（不部署）
```

## 八、来源与许可

后端基于 [CloudFlare-ImgBed](https://github.com/MarSeventh/CloudFlare-ImgBed)，前端基于 [Sanyue-ImgHub](https://github.com/MarSeventh/Sanyue-ImgHub)，遵循原项目 LICENSE。
