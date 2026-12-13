# Team Orchestrator

A generic **1+N multi-agent team** skill for [OpenCode](https://opencode.ai): one architect session plus long-lived subagent sessions, coordinating through files instead of chat memory.

一个给 OpenCode 用的通用「总设计师 + 长期下属」协作 skill：支持状态检查、派活、验收、文件记忆、会话失联后的恢复。项目只保留自己的协议差异。

## 为什么

- 会话会被压缩、关闭或删除，文件不会。
- 长期下属需要稳定边界，而不是每次重新解释角色。
- 恢复流程把「谁在线、任务在哪、下一步是什么」变成可检查的文件状态。
- 任务状态有唯一权威，STATUS 只是汇报，不再互相漂移。
- 检查器把能机械验证的规则（状态、Owner、证据、依赖、容量）变成错误/警告。

## 安装

把仓库放到 OpenCode 的全局 skills 目录，并安装三个命令：

```powershell
# Windows
git clone https://github.com/Aknpa-Kacyraho/team-orchestrator.git "$env:USERPROFILE\.config\opencode\skills\team-orchestrator"
New-Item -ItemType Directory -Force "$env:USERPROFILE\.config\opencode\commands" | Out-Null
Copy-Item "$env:USERPROFILE\.config\opencode\skills\team-orchestrator\commands\team*.md" "$env:USERPROFILE\.config\opencode\commands\"
```

```bash
# macOS / Linux
git clone https://github.com/Aknpa-Kacyraho/team-orchestrator.git ~/.config/opencode/skills/team-orchestrator
mkdir -p ~/.config/opencode/commands
cp ~/.config/opencode/skills/team-orchestrator/commands/team*.md ~/.config/opencode/commands/
```

已有安装目录时：

```bash
cd ~/.config/opencode/skills/team-orchestrator && git pull
```

也可以只放到项目级 `.opencode/skills/team-orchestrator/`；此时命令需要单独复制到 `.opencode/commands/`。

## 使用

```text
/team           # 日常状态检查：读权威状态 + 跑检查器，不 ping
/team-check     # 轻量结构检查：只读 BOARD/archive/sessions
/team-recover   # 完整恢复：只 ping 进行中/阻塞/必要 REVIEW 的下属
```

大多数情况下用 `/team`。只有需要继续执行中的任务，或父会话上下文丢失时，才用 `/team-recover`。

首次使用前，项目需要 `docs/team/`。从模板初始化：

```bash
mkdir -p docs/team
cp -r <skill>/templates/* docs/team/
# 替换 <...> 占位符，建立 roles/<role>/CHARTER|MEMORY|STATUS.md
```

已有项目可以继续使用 `<role>/` 布局；检查器同时识别 `<role>/` 与 `roles/<role>/`。

详细步骤见 `SKILL.md` 的「新项目初始化」。

## 目录结构

```text
team-orchestrator/
├── SKILL.md                 # 给 agent 的指令
├── references/OPERATIONS.md # 详细格式、检查器规则、迁移步骤
├── commands/
│   ├── team.md              # /team
│   ├── team-check.md        # /team-check
│   └── team-recover.md      # /team-recover
├── templates/               # 复制到项目 docs/team/
│   ├── PROTOCOL.md
│   ├── ARCHITECT.md
│   ├── CHARTER.md
│   ├── MEMORY.md
│   ├── STATUS.md
│   ├── BOARD.md
│   ├── HANDOFF.md
│   ├── RECOVERY.log.md
│   ├── START.md
│   ├── archive/YYYY-MM.md
│   └── sessions.json
├── scripts/team-check.mjs   # 只读结构/一致性检查
├── tests/fixture/           # CI 用的最小项目
└── .github/workflows/       # node --check + fixture 检查
```

## 检查脚本

```bash
node scripts/team-check.mjs /path/to/project
node scripts/team-check.mjs /path/to/project --json
node scripts/team-check.mjs /path/to/project --strict
node scripts/team-check.mjs /path/to/project --now 2026-12-02
```

检查：

- `PROTOCOL.md`、`BOARD.md`、`sessions.json` 是否存在
- BOARD 活跃任务表（固定 7 列）与 `archive/YYYY-MM.md`（固定 6 列）
- 任务状态枚举、重复 ID、DOING/REVIEW/BLOCKED 的 Owner/证据/解除条件
- 依赖不存在、循环、依赖已取消
- STATUS 固定头、更新时间、当前任务与 BOARD 的 Owner/状态一致性
- sessions v2（兼容旧格式）、角色目录、重复 sessionId、角色双布局
- HANDOFF 最小字段（更新时间/当前目标/下一步）
- BOARD/STATUS/MEMORY 体积、MEMORY 行数与单行长度

输出分为 `ERROR` / `WARNING` / `INFO`；`INFO` 表示合法但值得知道的状态（例如 BLOCKED 任务的依赖尚未完成），不要求清零。

退出码：`0` 通过，`1` 有 ERROR；`--strict` 时 WARNING 也算失败。脚本永远不修改文件。

## 从旧版迁移

旧版只有 `BOARD.md`（批次表 + 已完成表）和自由格式 `STATUS.md`。迁移时：

1. 备份 `docs/team` 到 `docs/team/migration/<日期>/`，记录 SHA。
2. 把 DONE/CANCELLED 移到 `archive/YYYY-MM.md`；活跃任务保留在 BOARD 的 `## 活跃任务` 表。
3. 旧 STATUS 内容移到 `STATUS.archive.md`，新 STATUS 写固定头。
4. sessions 转 v2；`lastTask` 人工核对后丢弃。
5. 生成 ID 对账表，确保每个旧 ID 在「活跃板 + 归档」中只出现一次。
6. 跑 `team-check --strict`，再跑一次 `/team` 和 `/team-recover` 验收。

## 设计边界

**通用**：权威边界、协议、记忆纪律、恢复流程、加人规则、模板与检查脚本。

**项目特定**：目录所有权、红线、验收命令、产品/设计规范、权限与 git/部署流程。

项目 `docs/team/PROTOCOL.md` 与本 skill 冲突时，以项目协议为准。

## License

MIT
