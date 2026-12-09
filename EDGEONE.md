# EdgeOne Pages 部署说明

本仓库 = 后端（原 CloudFlare-ImgBed）+ 前端（原 Sanyue-ImgHub）。前端源码在 `frontend/`，构建产物为 `frontend/dist`，后端函数源码在 `functions/`，EdgeOne 函数产物由构建命令生成到 `cloud-functions/`。

- 平台：EdgeOne Pages（Makers），国内站 / 国际站部署方式一致，无需差异化配置
- 仓库：https://github.com/LegspCpd/ImgHub
- 分支：`master`（唯一分支，推送即触发线上构建）
- 不使用 GitHub Pages，也不把 Actions 产物部署到 Pages

## 1. 构建配置

仓库根目录的 `edgeone.json` 会被平台自动读取，等价于控制台的“构建部署配置”，内容如下：

```json
{
  "installCommand": "npm install --workspace=@cloudflare-imgbed/common --workspace=@cloudflare-imgbed/edgeone --no-audit --no-fund && npm install --prefix frontend --no-audit --no-fund",
  "buildCommand": "node deploy/edgeone/generate.js && npm --prefix frontend run build",
  "outputDirectory": "./frontend/dist",
  "nodeVersion": "22.11.0",
  "rewrites": [
    {
      "source": "/*",
      "destination": "/index.html"
    }
  ],
  "cloudFunctions": {
    "nodejs": {
      "maxDuration": 120
    }
  }
}
```

控制台手动填写时使用同一组值：

安装命令：

```bash
npm install --workspace=@cloudflare-imgbed/common --workspace=@cloudflare-imgbed/edgeone --no-audit --no-fund && npm install --prefix frontend --no-audit --no-fund
```

构建命令：

```bash
node deploy/edgeone/generate.js && npm --prefix frontend run build
```

| 配置项 | 值 |
| --- | --- |
| 输出目录 | `./frontend/dist` |
| 函数目录 | `cloud-functions/`（构建时生成） |
| Node 版本 | `22.11.0` |
| 函数最长执行时间 | 120 秒 |

## 2. 运行时存储（必须配置）

EdgeOne 上没有 Cloudflare KV / D1，项目改用 EdgeOne Blob 实现 KV 语义，用于保存文件记录、系统设置、鉴权配置等。

- 在 EdgeOne 项目中创建 / 启用 Blob 存储
- 项目环境变量 `img_blob` 填 Blob 存储命名空间名；不填时默认使用 `imgbed`
- 存储结构：业务键原样保存，元数据旁路存到 `.meta/<key>`（含 TTL 过期时间，读取时惰性删除）

图片文件本体仍按原项目方式存放在各存储渠道（Telegram、Discord、HuggingFace、S3、WebDAV），在后台“存储设置”中配置，不占用 Blob。

## 3. 已做的适配

| 文件 / 目录 | 改动 |
| --- | --- |
| `deploy/edgeone/generate.js` | 构建时扫描 `functions/`，生成 `cloud-functions/`：业务代码复制到 `_app/`（重命名函数导出避免被注册为路由），按前缀生成 `api`、`upload`、`file`、`random`、`dav` 五个网关，并在网关内复刻原 `_middleware.js` 的鉴权、缓存头、CORS、数据库检查链路 |
| `deploy/edgeone/databaseAdapter.js` | EdgeOne Blob 版数据库适配器，对外保持原 KVAdapter 接口（`put/get/getWithMetadata/delete/list`、settings、index） |
| `cloud-functions/` | 生成产物，随仓库提交；构建时会重新生成 |
| `deploy/profiles/edgeone/package.json` | 新增 `@edgeone/pages-blob@0.0.21` 依赖 |
| `edgeone.json` | EdgeOne 构建配置（安装、构建、输出目录、SPA rewrite、函数时长） |
| `functions/upload/uploadTools.js` | 取客户端 IP 时优先读 EdgeOne 的 `eo-connecting-ip`，回退原 `cf-connecting-ip` 等头部 |
| `frontend/src/components/upload/UploadForm.vue` | 分块阈值统一为 4MB（原 20MB / 9MB / 16MB），适配 Cloud Functions 6MB 请求体上限；界面与交互未改 |
| `.github/workflows/edgeone-check.yml` | 仅做安装 + 生成 + 前端构建校验，不做任何部署 |
| 已删除的工作流 | `deploy-worker.yml`、`docker-publish.yml`、`publish-package.yml`、`sync-release.yml`、`sync-upstream.yml`、`regression.yml` |
| 已删除的产物 | `frontend-dist/`（旧预构建产物），改为构建时从 `frontend/` 现场构建 |

## 4. 平台限制

- Cloud Functions 请求体 / 响应体上限 6MB：上传按 4MB 分块；`/file` 代理超过 6MB 的文件会失败
- Edge Functions 请求体上限 1MB、代码包 5MB，本项目不使用 Edge Functions
- WebDAV 的 `PROPFIND` 等非常规方法与 `PUT` 分块行为依赖平台支持情况
- R2、D1 相关功能在 EdgeOne 不可用；KV 绑定名 `img_url` 不需要配置

## 5. 构建校验（GitHub Actions）

`.github/workflows/edgeone-check.yml`：push `master` / `main` 或手动触发，执行与 EdgeOne 相同的安装、函数生成、前端构建步骤，只验证能否构建成功，不产生部署。

## 6. 常用命令

```bash
# 仅生成 EdgeOne 函数产物（不安装依赖也能跑）
node deploy/edgeone/generate.js

# 完整构建（与 EdgeOne 一致，需要先安装依赖）
npm install --workspace=@cloudflare-imgbed/common --workspace=@cloudflare-imgbed/edgeone --no-audit --no-fund
npm install --prefix frontend --no-audit --no-fund
node deploy/edgeone/generate.js
npm --prefix frontend run build
```
