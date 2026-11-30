# 本机 WSL2 + Docker 构建环境记录

> 日期：2026-11-26
> 状态：**WSL2 / Ubuntu 26.04 / Docker Engine 已安装；`youju-tools:0.1.0` 构建成功；本机真实 age 31/31 通过；未连接 VPS**
> 目标：在本机构建 linux/amd64 的 `youju-tools` / `youju` 镜像，不依赖 Git remote、CI 或源码上传
> 边界：不改 VPS、Caddy、Compose、env、数据库；不清理、不重置、不提交当前 128 项未提交变更

---

## 1. 实际环境

| 项目 | 结果 |
| --- | --- |
| 系统 | Windows 11，Build 26300.9974（注册表 ProductName 显示 Windows 10 Pro） |
| 内存 | 约 16GB |
| 虚拟化 | 已启用；WSL2 可用 |
| WSL 运行时 | Microsoft WSL **3.0.1.0**（Microsoft Store 安装） |
| WSL 内核 | 6.18.40.1-1 |
| Linux 发行版 | **Ubuntu 26.04.1 LTS** |
| 发行版位置 | `D:\WSL\Ubuntu-26.04\ext4.vhdx` |
| 文件系统 | ext4，虚拟磁盘上限约 1TB，初始约 1.45GB |
| Docker Engine | **29.1.3**（Ubuntu 包，WSL 内运行） |
| Docker Compose | 2.40.3 |
| Docker Buildx | 0.30.1 |
| age（WSL apt） | 1.2.1（Ubuntu 包；未用于本次验收） |
| 验收 age | 1.1.1（从 `youju-tools:0.1.0` 复制，与生产一致） |
| Docker Desktop | **未安装**（为避免 C: 程序与数据） |
| Docker 数据 | `/var/lib/docker`，位于 D: 的 WSL VHDX 内（初始约 1.4GB） |
| C: 占用 | 安装后 C: 可用约 47.7GB（WSL 运行时/注册信息等小体积文件）；D: 可用约 288.6GB |

安装方式：

```powershell
wsl --install -d Ubuntu-26.04 --location D:\WSL\Ubuntu-26.04 --no-launch
```

WSL 内安装：

```bash
apt-get install -y docker.io docker-buildx docker-compose-v2 age
```

`/etc/wsl.conf` 启用 systemd，并默认 root：

```ini
[boot]
systemd=true

[user]
default=root
```

---

## 2. 为什么没有安装 Docker Desktop

用户要求尽量不装 C:。Docker Desktop 的程序文件通常固定在 C:，且需要 GUI/许可；本机改用 **WSL Ubuntu 内的 Docker Engine**：

- 提供相同的 `docker` / `docker compose` / `docker buildx` CLI。
- 原生 linux/amd64，无需模拟。
- Docker 数据在 D: 的 WSL VHDX 内。
- 不需要 Docker Desktop 登录或 GUI。

如果后续确实需要 Docker Desktop，可另行安装；当前构建路径不依赖它。

---

## 3. 镜像源

Docker Hub 直连在当前网络被拒绝：

```text
dial tcp 202.160.129.36:443: connect: connection refused
```

已在 `/etc/docker/daemon.json` 配置镜像源：

```json
{
  "registry-mirrors": [
    "https://docker.m.daocloud.io",
    "https://docker.1ms.run",
    "https://docker.xuanyuan.me"
  ]
}
```

`hello-world` 已成功拉取并运行。

注意：

- 镜像源是第三方代理；正式生产镜像应校验 digest/来源。
- 当前构建使用官方 `node:26.7.0-bookworm` / `node:26.7.0-slim` 标签；构建完成后记录 digest。
- 不在仓库/日志中记录 registry 凭据；当前未使用账号登录。

---

## 4. 验证结果

```text
wsl --version        WSL 3.0.1.0
wsl -l -v            Ubuntu-26.04  VERSION 2
docker version       Engine 29.1.3, linux/amd64
docker compose version  2.40.3
docker buildx version   0.30.1
docker run --rm hello-world   成功
```

`systemctl --failed` 仅显示 `systemd-binfmt.service` 失败；不影响 Docker。Docker 服务为 active。

---

## 5. 镜像构建

执行位置：WSL Ubuntu，仓库挂载 `/mnt/d/Game/Webgames`。

```bash
cd /mnt/d/Game/Webgames
docker buildx build --platform linux/amd64 --target tools -t youju-tools:0.1.0 --load .
```

当前状态：**构建成功**。

```text
image: youju-tools:0.1.0
id:    sha256:66442bf13d71a942c852c15a47cd740714c1379598ff9ad52e47c576c8c0f2c5
age:   1.1.1
```

验证：

```bash
docker run --rm youju-tools:0.1.0 sh -lc \
  'command -v age; age --version; command -v age-keygen; age-keygen --version'
docker image inspect youju-tools:0.1.0 --format '{{.Id}} {{.RepoDigests}}'
```

结果：`/usr/bin/age` 1.1.1、`/usr/bin/age-keygen` 1.1.1；不是 Windows `.cmd` 测试替身。

---

## 6. P4-1 验收脚本环境

`p4-1-acceptance.mjs` 需要完整仓库、`.next` 构建和 `better-sqlite3`；最小 tools 镜像不包含 `src`/`.next`，不能直接在其中运行。

可以在 WSL Ubuntu 中：

- 复制仓库到 WSL 原生目录（避免 `/mnt/d` 性能与 Windows `node_modules` 污染）。
- 安装 Node 26、真实 age。
- `npm ci` + `npm run build`。
- 设置 `P4_AGE_BIN=/usr/bin/age` 后运行验收脚本。

实际执行（2026-11-26）：

- 复制仓库到 `/root/youju-acceptance`。
- 复用 `youju-tools:0.1.0` 内的 Linux `node_modules`，避免重复 `npm ci`。
- 安装 Node 26.7.0；`npm run build` 成功。
- 真实 age 1.1.1；`31/31 checks passed`，`encryptionMode=external-age`。
- 证据：`docs/verification/p4-1-real-age-local-evidence.json`。
- 报告：`docs/verification/p4-1-real-age-local-acceptance.md`。

不要在 Windows 上使用 `p4-test-age-shim.cmd` 代替真实 age。

---

## 7. 安全与边界

- 不把 WSL 密码、Docker 凭据、age identity、webhook secret 发到聊天。
- 不清理、不重置、不提交当前 128 项未提交变更。
- 不修改 VPS、Caddy、Compose、env、数据库。
- 不执行 VPS 备份/恢复；P4-1 真实备份仍需 VPS/tools 与独立恢复环境，另行授权。
- 镜像交付 VPS 前另行授权。

---

## 8. 完成标准

- [x] WSL 3.0.1 + Ubuntu 26.04，VERSION=2，VHDX 在 D:。
- [x] Docker Engine / Compose / Buildx 可用。
- [x] `hello-world` 成功。
- [x] `youju-tools:0.1.0` 构建成功。
- [x] 容器内 age / age-keygen 1.1.1。
- [x] 记录 image digest（`sha256:66442bf...`）与构建日志。
- [x] P4-1 本机验收脚本 31/31（`external-age`）；VPS/异地/独立恢复未执行。
