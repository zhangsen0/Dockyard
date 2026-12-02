# 🐳 Dockyard

一个跑在 Cloudflare Workers 上的容器镜像仓库边缘缓存/加速服务。把镜像仓库请求转发到上游 registry，用来解决部分网络环境下无法直连 Docker Hub、gcr.io、ghcr.io 等仓库的问题。

> 本项目基于 [cmliu/CF-Workers-docker.io](https://github.com/cmliu/CF-Workers-docker.io) 二次整理，保留原有全部功能，并额外提供一份**混淆发行版**。

![Dockyard](./img.png)

## 📦 目录结构

| 路径 | 说明 |
| --- | --- |
| `_worker.js` | 原始明文实现，逻辑完整、带注释，便于阅读和改 |
| `Dockyard-小说混淆版.js` | 混淆发行版，功能与 `_worker.js` 完全等价 |
| `build/logic.js` | 混淆版的可读源，构建时与干扰文本拼接 |
| `build/build.py` | 构建脚本，产出 `Dockyard-小说混淆版.js` 与 `dist/worker.js` |
| `dist/worker.js` | 部署包，`wrangler` 直接上传这个文件 |
| `test/parity.mjs` | 明文版 / 混淆版行为等价性回归测试 |

## 🚀 部署

### 方式一：手动上传部署包（推荐）

```shell
npm i -D wrangler
python build/build.py          # 生成 dist/worker.js
npx wrangler deploy            # 读取 wrangler.toml 上传
```

多环境可以用 `--name` 区分，互不覆盖：

```shell
npx wrangler deploy --name dockyard-test   # 测试
npx wrangler deploy --name dockyard        # 生产
```

### 方式二：Workers 控制台

复制 `Dockyard-小说混淆版.js` 或 `_worker.js` 全文，粘贴到 Workers 编辑器，保存并部署。

### 方式三：Pages

`Fork` 本仓库后连接 GitHub，构建输出目录留空，入口用 `_worker.js` 即可。

## ⚙️ 使用

假设你的 Worker 域名是 `dockyard.example.com`。

### 1. 直接在镜像路径前加域名

```shell
docker pull dockyard.example.com/library/nginx:latest
docker pull dockyard.example.com/stilleshan/frpc:latest
```

### 2. 配置 Docker 镜像加速

`/etc/docker/daemon.json`：

```json
{
  "registry-mirrors": ["https://dockyard.example.com"]
}
```

```shell
sudo systemctl daemon-reload && sudo systemctl restart docker
```

### 3. 按主机名分流

用子域前缀选择上游仓库，无需改客户端配置：

| 访问域名 | 上游 |
| --- | --- |
| `quay.example.com` | quay.io |
| `gcr.example.com` | gcr.io |
| `k8s-gcr.example.com` | k8s.gcr.io |
| `k8s.example.com` | registry.k8s.io |
| `ghcr.example.com` | ghcr.io |
| `cloudsmith.example.com` | docker.cloudsmith.io |
| `nvcr.example.com` | nvcr.io |
| 其他 / `test.example.com` | registry-1.docker.io |

也可以直接用查询参数指定：`?ns=ghcr.io`、`?hubhost=quay.io`。

## 🔧 环境变量

| 变量 | 作用 |
| --- | --- |
| `URL` | 首页跳转地址；填 `nginx` 则显示 nginx 默认页 |
| `URL302` | 首页 302 跳转地址 |
| `UA` | 额外拦截的爬虫 UA，空格或逗号分隔（默认已含 `netcraft`） |
| `DOCKER_USER` | Docker Hub 用户名，用登录额度替代匿名额度 |
| `DOCKER_PASS` | Docker Hub 密码或 Access Token（推荐 Token） |

### 关于 Docker Hub 限流

匿名拉取按**出口 IP** 计额（100 次/小时）。Cloudflare Workers 的出口 IPv6 被 Docker Hub 聚合成同一个配额桶，所以匿名额度基本常年为 0，会返回：

```json
{"errors":[{"code":"TOOMANYREQUESTS","message":"You have reached your unauthenticated pull rate limit."}]}
```

解决办法是走认证，两种都支持：

1. **Worker 变量（推荐）** —— 配了 `DOCKER_USER` / `DOCKER_PASS` 后，Worker 换 token 时自动带上 Basic，所有客户端（含 `registry-mirrors` 和 containerd）透明生效，额度提升到 200 次/6 小时。
   ```shell
   npx wrangler secret put DOCKER_USER
   npx wrangler secret put DOCKER_PASS
   ```
2. **客户端登录** —— `docker login dockyard.example.com`，Worker 会把你的 Basic 透传给 `auth.docker.io`，并用签发的 Bearer 直连上游。只对 `docker pull dockyard.example.com/...` 这种写法有效，`registry-mirrors` 模式不会带凭据。

判断当前是否已认证，看响应头 `docker-ratelimit-source`：显示具体 IPv4 说明走了登录额度；显示 `2a06:98c0:...` 这类 IPv6 前缀说明还是匿名。

## 🧪 测试

```shell
node test/parity.mjs   # 明文版与混淆版逐请求比对
node test/auth.mjs     # 认证分支断言
```

`parity` 覆盖首页、伪装页、`/v1/*`、`/v2/*`、token、重定向、预检、UA 拦截、主机分流、Bearer 透传、Basic 换票等 29 组用例，要求响应与出站请求（含 Authorization / Host）完全一致。

## 📝 关于混淆版

`Dockyard-小说混淆版.js` 的构造方式：

1. 前置一段大体量公版小说文本数组作为填充，文件体积大、按普通文本呈现；
2. 关键特征串（上游域名、鉴权头、UA 名单等）不出现明文，统一由 `String.fromCharCode` 与字符串拼接在运行时生成；
3. 业务代码使用中文标识符并压缩为高密度行，去掉注释与格式化结构；
4. 逻辑与 `_worker.js` 保持一致，由 `test/parity.mjs` 保证等价。

改动逻辑时请改 `build/logic.js`，再跑 `python build/build.py` 重新生成，不要在混淆产物上直接手改。

## ⚠️ 免责声明

根据 [Cloudflare 服务条款](https://www.cloudflare.com/zh-cn/terms/) 2.2.1 (j)，将服务用于提供 VPN 或其他类似代理服务可能违反条款，存在账号受限风险，请自行评估。

部署后可能被 Netcraft 等机构扫描并投诉，从而导致域名被标记。请勿用于任何违法用途，本项目仅供学习与技术研究。

## 🙏 致谢

- [cmliu/CF-Workers-docker.io](https://github.com/cmliu/CF-Workers-docker.io) —— 原始实现
- [Cloudflare Workers](https://workers.cloudflare.com/) —— 运行平台
