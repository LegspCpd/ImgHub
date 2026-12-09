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

## 二、必须配置的运行时变量

| 变量 / 资源 | 说明 |
| --- | --- |
| Blob 存储 | 在 EdgeOne 项目中创建 / 启用 Blob 存储，用于保存文件记录、系统设置、鉴权等数据 |
| `img_blob` | Blob 存储命名空间名，不填时默认 `imgbed` |

EdgeOne 没有 Cloudflare KV / D1，项目用 Blob 以 KV 语义存储：业务键原样保存，元数据旁路写入 `.meta/<key>`（含 TTL，读取时惰性删除）。图片文件本体不存 Blob，仍由下面任一存储渠道保存。

不需要配置 `img_url`：数据库检查已固定为 Blob 模式，KV 绑定不会被读取。

## 三、图片存储渠道

后台「存储设置」中配置，多选其一或混用：

- Telegram（Bot Token + Chat ID）
- Discord（Bot Token + Channel ID）
- HuggingFace（仓库 + Token）
- S3 兼容存储（Endpoint / Bucket / AK / SK）
- WebDAV（地址 / 用户名 / 密码）

R2、D1 相关能力在 EdgeOne 不可用；Cloudflare KV 绑定名 `img_url` 无需配置。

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
