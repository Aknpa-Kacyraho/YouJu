# P4-1 基础镜像来源核验（Docker Hub 上游）

> 日期：2026-11-26
> 状态：**上游核对通过；Dockerfile 未修改；未授权固定 digest**
> 范围：`node:26.7.0-bookworm`、`node:26.7.0-slim`
> 方法：Docker Hub 官方 tag API（浏览器访问）对比 DaoCloud 镜像源 `docker buildx imagetools inspect`

---

## 1. 结果

| Tag | 上游 index digest | 上游 linux/amd64 digest | 镜像源 index | 镜像源 amd64 | 结果 |
| --- | --- | --- | --- | --- | --- |
| `26.7.0-bookworm` | `sha256:e929171d35b9df7773a3ec5b068e387fa109441dc90f91e6560af5d39b7e9bf1` | `sha256:158304f335472bdd3fe88be1c4d37e5d83f3d1fd57da656863c24e7d889e4dea` | 同左 | 同左 | **一致** |
| `26.7.0-slim` | `sha256:5758d367d7b4f48b73a9bb3530e687e47efb289f3b43f9c0450a25225ae0db5d` | `sha256:1c6ce06680001e792161617ed4ee0eea8b5a13560253b19c4fe96618eb7d129e` | 同左 | 同左 | **一致** |

Docker Hub 元数据：

- bookworm：`last_updated=2026-08-25T17:40:19Z`，amd64 size 412,512,146 bytes。
- slim：`last_updated=2026-08-25T05:42:32Z`，amd64 size 84,786,967 bytes。

---

## 2. 解释

- 对这两个具体 tag，DaoCloud 镜像源返回的 index 与 linux/amd64 manifest digest 与 Docker Hub 上游一致。
- 这降低了“镜像源返回不同内容”的风险，但**不能证明**构建机、网络或镜像源在所有时间点都可信。
- 未来 tag 更新或换镜像源时必须重新核对；不要复用本次结论。
- `youju-tools:0.1.0` 的 image ID `sha256:66442bf...` 是最终镜像 ID，不是基础镜像来源证明。

---

## 3. 建议的 Dockerfile 变更（未执行）

单独授权后再改：

```dockerfile
FROM node:26.7.0-bookworm@sha256:e929171d35b9df7773a3ec5b068e387fa109441dc90f91e6560af5d39b7e9bf1 AS deps
FROM node:26.7.0-bookworm@sha256:e929171d35b9df7773a3ec5b068e387fa109441dc90f91e6560af5d39b7e9bf1 AS builder

FROM node:26.7.0-slim@sha256:5758d367d7b4f48b73a9bb3530e687e47efb289f3b43f9c0450a25225ae0db5d AS runner
FROM node:26.7.0-slim@sha256:5758d367d7b4f48b73a9bb3530e687e47efb289f3b43f9c0450a25225ae0db5d AS tools
```

注意：

- 使用 index digest 可保持多架构解析；当前构建目标为 linux/amd64。
- 修改后必须重新构建 runner/tools，并记录新的最终 image digest。
- 不改其他未提交变更；需单独授权代码修改。

---

## 4. 构建记录模板

```text
source:        commit / worktree state
docker:        <version>
buildx:        <version>
platform:      linux/amd64
base bookworm: sha256:e929...
base slim:     sha256:5758...
command:       docker buildx build --platform linux/amd64 --target tools ...
final image:   sha256:...
age:           1.1.1
built at:      <timestamp>
```

---

## 5. 边界

- 未修改 Dockerfile；未重新构建；未连接 VPS。
- 未创建云资源或凭据；未生成生产密钥。
- 本报告只证明本次查询时两个 tag 的 digest 与上游一致。
