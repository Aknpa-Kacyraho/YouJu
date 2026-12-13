# Team Orchestrator

A generic **1+N multi-agent team** skill for [OpenCode](https://opencode.ai): one architect session plus long-lived subagent sessions, coordinating through files instead of chat memory.

一个给 OpenCode 用的通用「总设计师 + 长期下属」协作 skill：支持派活、验收、文件记忆、会话失联后的恢复。项目只保留自己的协议差异。

## 为什么

- 会话会被压缩、关闭或删除，文件不会。
- 长期下属需要稳定边界，而不是每次重新解释角色。
- 恢复流程把「谁在线、任务在哪、下一步是什么」变成可检查的文件状态。

## 安装

把仓库放到 OpenCode 的全局 skills 目录：

```powershell
# Windows
git clone https://github.com/Aknpa-Kacyraho/team-orchestrator.git "$env:USERPROFILE\.config\opencode\skills\team-orchestrator"
Copy-Item "$env:USERPROFILE\.config\opencode\skills\team-orchestrator\commands\team.md" "$env:USERPROFILE\.config\opencode\commands\team.md"
```

```bash
# macOS / Linux
git clone https://github.com/Aknpa-Kacyraho/team-orchestrator.git ~/.config/opencode/skills/team-orchestrator
mkdir -p ~/.config/opencode/commands
cp ~/.config/opencode/skills/team-orchestrator/commands/team.md ~/.config/opencode/commands/team.md
```

如果已有安装目录，先备份或直接更新：

```bash
cd ~/.config/opencode/skills/team-orchestrator && git pull
```

也可以只放到项目级 `.opencode/skills/team-orchestrator/`；此时 `/team` 命令需要单独复制到 `.opencode/commands/team.md`。

## 使用

在任意项目里：

```text
/team
```

或显式加载 skill：

```text
@team-orchestrator
```

首次使用前，项目需要 `docs/team/`。从模板初始化：

```bash
mkdir -p docs/team/demo
cp -r <skill>/templates/* docs/team/
# 然后替换 <...> 占位符，建立 <role>/CHARTER|MEMORY|STATUS.md
```

详细步骤见 `SKILL.md` 的「新项目初始化」。

## 目录结构

```text
team-orchestrator/
├── SKILL.md                 # 给 agent 的指令
├── commands/team.md         # 全局 /team 薄命令
├── templates/               # 复制到项目 docs/team/
│   ├── PROTOCOL.md
│   ├── ARCHITECT.md
│   ├── CHARTER.md
│   ├── MEMORY.md
│   ├── STATUS.md
│   ├── BOARD.md
│   ├── START.md
│   └── sessions.json
├── scripts/team-check.mjs   # 只读结构检查
├── tests/fixture/           # CI 用的最小项目
└── .github/workflows/       # node --check + fixture 检查
```

## 检查脚本

```bash
node scripts/team-check.mjs /path/to/project
node scripts/team-check.mjs /path/to/project --json
```

检查：

- `docs/team/PROTOCOL.md`、`BOARD.md`、`sessions.json` 是否存在
- `sessions.json` 是否为合法 JSON，角色是否有 `agent`
- 每个角色的 `CHARTER.md`、`MEMORY.md`、`STATUS.md`
- `sessionId` 是否重复
- 未在 `sessions.json` 登记的角色目录

退出码：`0` 通过，`1` 有错误。

## 设计边界

**通用**：协议、记忆纪律、恢复流程、加人规则、模板与检查脚本。

**项目特定**：目录所有权、红线、验收命令、产品/设计规范、权限与 git/部署流程。

项目 `docs/team/PROTOCOL.md` 与本 skill 冲突时，以项目协议为准。

## License

MIT
