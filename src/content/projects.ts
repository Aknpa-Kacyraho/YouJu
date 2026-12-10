export type ProjectStatus = "in-development" | "completed" | "archived";

export interface ProjectScreenshot {
  src: string;
  alt: string;
  caption: string;
}

export interface Project {
  slug: string;
  title: string;
  subtitle: string;
  kind?: string;
  summary: string;
  status: ProjectStatus;
  version?: string;
  license?: string;
  tags?: string[];
  stack: string[];
  highlights: string[];
  architecture: string[];
  progress: string[];
  repoUrl: string | null;
  demoUrl: string | null;
  demoLabel?: string;
  featured: boolean;
  cover: string | null;
  overview: string[];
  screenshots: ProjectScreenshot[];
}

export const projectStatusLabels: Record<ProjectStatus, string> = {
  "in-development": "开发中",
  completed: "已完成",
  archived: "已归档",
};

export const projects: Project[] = [
  {
    slug: "youju",
    title: "YouJu · 游局",
    subtitle: "自托管浏览器多人游戏平台",
    kind: "自托管 Web 平台",
    summary:
      "房间码加入，服务端权威，快速与长期两种节奏；已公开开放，主推《落槌》，同步与棋类已归档。",
    status: "in-development",
    stack: [
      "Next.js 16",
      "React 19",
      "TypeScript",
      "Prisma 7",
      "SQLite",
      "SSE",
    ],
    highlights: [
      "房间码加入与邀请制房间",
      "快速游戏：落槌（2–6 人）、炮术（2–4 人）；同步、棋类与暗牌竞速已归档",
      "《逆页酒馆》2–4 人、6 章异步原创剧情与私人角色场景",
      "《日之地酒馆》5 日旧原型已归档，不再作为公开主推",
      "共谋、猫鼠保留为归档实验，不再作为主推内容",
      "服务端权威与玩家投影",
      "长期游戏框架与管理员结算",
    ],
    architecture: [
      "Next.js App Router + React Server Components 承载页面与 API。",
      "Prisma 7 + SQLite WAL 保存房间、对局、提交与结算快照。",
      "SSE 只发送版本/信号，断线后从数据库重新投影。",
      "游戏规则保持纯函数，平台负责鉴权、事务、投影与实时通知。",
    ],
    progress: [
      "房间与认证：完成",
      "《逆页酒馆》第一切片在线；《日之地酒馆》/共谋/猫鼠已归档",
      "长期剧情房间：单人离线不清理，全员退出 5 分钟后关闭；玩家不可认输，第一切片完成",
      "VPS 部署、备份与独立恢复：完成",
      "ICP 备案：通过（2026-11-30）",
      "公安联网备案：通过（2026-12-05）",
      "公开开放：已开放（2026-12-05）",
    ],
    repoUrl: null,
    demoUrl: "https://play.kacyraho.site",
    demoLabel: "在线体验",
    featured: true,
    cover: null,
    overview: [
      "游局是一个自托管的浏览器多人游戏平台。玩家通过房间码加入，不需要安装客户端。",
      "它面向朋友和小型社群，目标是把房间、对局和长期推进都留在自己的服务器上。",
      "房间、认证、快速游戏与长期游戏框架已经完成；生产环境已部署，独立恢复演练通过。",
      "2026-12-05 起 play 已公开开放；当前主推《落槌》（2–6 人）与原创剧情《逆页酒馆》（2–4 人、6 章第一卷），炮术保留观察；《同步》《四子棋》《黑白棋》《翻色棋》《暗牌竞速》《日之地酒馆》《共谋》《猫鼠》已归档，长期框架尚未开放生产。",
    ],
    screenshots: [
      {
        src: "/hub/youju/game.png",
        alt: "游局暗牌竞速对局界面，显示三张手牌、四名玩家和计分栏。",
        caption: "开发版 · 对局界面，暗牌竞速演示局。",
      },
      {
        src: "/hub/youju/room.png",
        alt: "游局房间界面，显示聊天记录、四名演示玩家和已失效的邀请码。",
        caption: "开发版 · 演示房间，邀请码已失效。",
      },
      {
        src: "/hub/youju/enter.png",
        alt: "游局入口界面，显示游客进入和邮箱登录表单。",
        caption: "开发版 · 入口，游客进入与邮箱登录。",
      },
    ],
  },
  {
    slug: "comsol-mcp",
    title: "COMSOL MCP",
    subtitle: "让 AI 直接驱动 COMSOL Multiphysics",
    kind: "本地 MCP server",
    summary:
      "把 COMSOL 的建模、网格、求解与导出暴露成 MCP 工具；AI 客户端操作模型时，COMSOL Desktop 可以同步看到结果。",
    status: "in-development",
    tags: ["Open Source"],
    stack: ["Python", "MCP", "MPh", "JPype", "COMSOL"],
    highlights: [
      "参数、几何、物理场、材料、网格、求解、评估与绘图全流程工具",
      "COMSOL Desktop 以 client 模式共享同一会话，改动实时可见",
      "comsol_python 逃生口，可直接操作底层 Java Model",
      "长求解后台执行并轮询状态，覆盖保存前自动生成 .bak 备份",
    ],
    architecture: [
      "MCP Python SDK 负责 stdio 协议与工具 schema。",
      "MPh + JPype 连接 COMSOL server（默认端口 2036）。",
      "常用建模步骤封装为结构化工具，同时保留原始 Python 接口。",
      "日志只写文件，stdout 留给 MCP 协议消息。",
    ],
    progress: [
      "本机 COMSOL 6.4 上完成建模、求解与导出验证",
      "提供 opencode、Claude Desktop、DSH、Cline 配置示例",
      "以 Windows 为主；截图与部分辅助能力依赖 Windows",
    ],
    repoUrl: "https://github.com/Aknpa-Kacyraho/comsol-mcp",
    demoUrl: null,
    demoLabel: "本地运行 · 需要 COMSOL 许可",
    featured: true,
    cover: null,
    overview: [
      "comsol-mcp 是一个本地 MCP server，让 AI 助手可以驱动 Windows 上的 COMSOL Multiphysics：建几何、设参数、生成网格、求解、评估场并导出图片。",
      "它不替代 COMSOL，而是把重复的建模步骤变成可组合的工具调用；需要时仍可以用 comsol_python 直接操作底层 Java 对象。",
      "项目当前以本地使用为主，依赖有效的 COMSOL 许可证与 Windows 环境。",
    ],
    screenshots: [],
  },
  {
    slug: "lightnovel",
    title: "Ka小说家 · Lightnovel",
    subtitle: "本地优先的日文轻小说翻译与阅读 App",
    kind: "Android 应用",
    summary:
      "Android 原生日文轻小说阅读器：导入 TXT/EPUB、抓取在线章节、调用翻译端点，并把术语、人物与阅读进度留在本机。",
    status: "in-development",
    version: "v1.9.6",
    license: "AGPL-3.0",
    stack: ["Kotlin", "Jetpack Compose", "Android", "LLM API", "AGPL-3.0"],
    highlights: [
      "书架、发现、任务、设置四个一级入口；本地 TXT / EPUB 导入",
      "Kakuyomu 与成为小说家吧搜索、下载与章节增量同步",
      "DeepSeek 与 OpenAI-compatible 翻译端点，支持模型校准与预算",
      "每本书独立保存术语、人物、章节梗概、译文版本与阅读进度",
    ],
    architecture: [
      "main 分支只维护 Kotlin + Jetpack Compose 原生客户端，旧 Web/Python 实现归档只读。",
      "每本书使用独立 story.json 保存术语、人物卡、前情与风格，翻译时只注入相关上下文。",
      "API Key 存放在 Android Keystore；书籍、译文与备份默认只留在设备本机。",
      "备份导入兼容旧 Python 版本，恢复后可验证；Release APK 使用独立证书签名。",
    ],
    progress: [
      "当前版本 1.9.6（versionCode 70）",
      "CI 执行 JVM 测试、lint 与 debug 构建",
      "标签构建额外执行签名 Release 与证书验证",
    ],
    repoUrl: "https://github.com/Aknpa-Kacyraho/lightnovel",
    demoUrl: null,
    demoLabel: "Android 应用 · GitHub 下载",
    featured: false,
    cover: null,
    overview: [
      "Ka小说家是一个本地优先的日文轻小说翻译与阅读工具。目标是把翻译、术语管理和阅读进度放在自己的设备上，而不是依赖云端账号。",
      "当前 Android 客户端支持本地导入、在线书源、翻译任务、术语表、人物卡、世界线与备份恢复。",
      "项目以 AGPL-3.0-or-later 发布；书籍内容、API Key 与签名材料都不进入仓库。",
    ],
    screenshots: [],
  },
  {
    slug: "cs2-weaponpaints",
    title: "CS2 Skins",
    subtitle: "武器皮肤与饰品插件（WeaponPaints）",
    kind: "CS2 服务器插件",
    summary:
      "在 CS2 服务器里按玩家选择应用武器皮肤、刀、手套、探员、音乐盒与胸章；选择存入 MySQL，连接时自动加载。",
    status: "completed",
    tags: ["Plugin"],
    stack: ["C#", "CounterStrikeSharp", "MySQL", "PHP"],
    highlights: [
      "武器皮肤支持磨损、种子、名称标签、StatTrak 与挂件槽位",
      "刀、手套、探员、音乐盒、胸章与 T/CT 分开选择",
      "玩家选择持久化到 MySQL，连接服务器时自动恢复",
      "附带基础 PHP 页面，用于选择皮肤与调整磨损/种子",
    ],
    architecture: [
      "基于 CounterStrikeSharp 的事件与菜单扩展，配套 MenuManager、PlayerSettings 与 AnyBaseLib。",
      "插件读取玩家皮肤表并在武器实体上应用外观属性。",
      "Web 页面与插件共用 MySQL 数据；StatTrak 状态在断线时同步回库。",
    ],
    progress: [
      "仓库包含插件与基础 Web 选皮肤页面",
      "依赖 CounterStrikeSharp 运行时与 MySQL/MariaDB",
      "使用外观插件可能与 Valve 服务器指引冲突，需要自行评估风险",
    ],
    repoUrl: "https://github.com/Aknpa-Kacyraho/CS2-Skins",
    demoUrl: null,
    demoLabel: "服务器插件 · 需自建 CS2 服",
    featured: false,
    cover: null,
    overview: [
      "这是一个 Counter-Strike 2 服务器的外观插件，基于 CounterStrikeSharp 生态，让玩家在服务器里使用自定义武器皮肤、刀、手套与其他饰品。",
      "插件把玩家选择写入 MySQL，并在连接时加载；仓库同时包含一个基础的 PHP 选择页面。",
      "它不是官方功能，使用前需要确认服务器指引与所在社区的要求。",
    ],
    screenshots: [],
  },
  {
    slug: "cs2-rtd",
    title: "RollTheDice · CS2",
    subtitle: "171 个骰子、68 条组合技的娱乐插件",
    kind: "CS2 娱乐插件",
    summary:
      "基于 Kandru/cs2-roll-the-dice 深度修改的 CS2 娱乐插件：每回合摇骰子获得随机效果，扩展到多骰叠加、组合技与四档稀有度。",
    status: "completed",
    license: "GPLv3",
    tags: ["Plugin"],
    stack: ["C#", "CounterStrikeSharp", "JSON", "Particle System"],
    highlights: [
      "171 个骰子，覆盖战斗、生存、移动、经济、团队与全局效果",
      "68 条组合技：两名玩家持有特定骰子对时双方增强",
      "普通 / 稀有 / 史诗 / 传说 / combo 四档抽取与全服播报",
      "统一 Buff 与无敌结算；171 个骰子逐一配置分类粒子",
    ],
    architecture: [
      "基于 CounterStrikeSharp 的回合、伤害、击杀与玩家事件钩子。",
      "StackingBonusManager 统一结算伤害、减伤、移速等叠加 Buff。",
      "每个骰子的参数由 JSON 配置，支持地图级覆盖。",
      "CheatGuard 在 sv_cheats 环境下限制非管理员的作弊指令与常见 cvar。",
    ],
    progress: [
      "基于 Kandru/cs2-roll-the-dice 深度修改，保留原作者版权与 GPLv3",
      "全中文界面；骰子名称、描述与粒子均逐项配置",
      "仓库持续更新，最新提交集中在效果与粒子调整",
    ],
    repoUrl: "https://github.com/Aknpa-Kacyraho/CS2-RTD",
    demoUrl: null,
    demoLabel: "服务器插件 · 需自建 CS2 服",
    featured: false,
    cover: null,
    overview: [
      "RollTheDice 是一个 CS2 娱乐插件：每回合摇骰子获得随机效果，把普通对局变成带组合技与稀有度抽取的乱斗。",
      "这个版本在原项目基础上扩展到 171 个骰子、68 条组合技、多骰叠加与统一 Buff 系统，并补齐全中文界面和分类粒子。",
      "项目遵循 GPLv3，保留原作者的版权与署名。",
    ],
    screenshots: [],
  },
  {
    slug: "team-orchestrator",
    title: "Team Orchestrator",
    subtitle: "OpenCode 的 1+N 多 agent 团队 skill",
    kind: "OpenCode skill",
    summary:
      "一个总设计师 + 长期下属的协作 skill：状态检查、派活、验收、文件记忆与会话失联恢复，把团队协调变成可检查的文件状态。",
    status: "completed",
    tags: ["Open Source"],
    stack: ["JavaScript", "Node.js", "OpenCode", "Markdown"],
    highlights: [
      "1 个架构会话 + N 个长期下属的 1+N 结构",
      "以文件为权威状态，而不是依赖聊天记忆",
      "team-check 检查器覆盖状态、Owner、证据、依赖与容量",
      "会话压缩或丢失后可按 RECOVERY 流程恢复",
    ],
    architecture: [
      "SKILL.md 定义 agent 行为，commands 提供 /team、/team-check、/team-recover。",
      "templates 复制到项目 docs/team/，由项目自己保存协议差异。",
      "scripts/team-check.mjs 只读检查 BOARD、archive、sessions 与 STATUS 一致性。",
      "CI 用 node --check 与最小 fixture 项目验证。",
    ],
    progress: [
      "MIT 许可发布",
      "已用于个人站/游局仓库的团队协作",
      "检查器支持 --json 与 --strict",
    ],
    repoUrl: "https://github.com/Aknpa-Kacyraho/team-orchestrator",
    demoUrl: null,
    demoLabel: "OpenCode skill · MIT",
    featured: false,
    cover: null,
    overview: [
      "Team Orchestrator 是给 OpenCode 用的通用团队 skill：一个总设计师会话带多个长期下属，通过文件而不是聊天历史协调。",
      "它把“谁在线、任务在哪、下一步是什么”变成可检查的 Markdown 状态，并提供失联恢复与结构检查脚本。",
      "项目只保留自己的协议差异，通用恢复流程、模板和检查器由 skill 提供。",
    ],
    screenshots: [],
  },
  {
    slug: "cs2-npc-framework",
    title: "CS2 NPC Framework",
    subtitle: "基于 cs_script 的轻量 NPC 框架",
    kind: "CS2 脚本框架",
    summary:
      "用 CS2 原生 JavaScript 脚本系统做 NPC：实体绑定、tick、生命周期、伤害与行为注册；附带武器与 HUD 模块。",
    status: "in-development",
    version: "v1.5.1",
    license: "PolyForm Noncommercial 1.0.0（v1.5.0 及更早 MIT）",
    tags: ["Open Source"],
    stack: ["JavaScript", "CS2", "cs_script", "PowerShell"],
    highlights: [
      "预置实体 → 持续运行的 NPC，支持 IDLE / CHASE / ATTACK",
      "行为注册表：写自己的 behavior 就能做巡逻怪、守卫或 Boss",
      "武器与 HUD 模块可独立加载，带示例与验证清单",
      "Listen Server 实机验证；Dedicated Server 不支持",
    ],
    architecture: [
      "src 下按 core / systems / integration 拆分，构建为单文件 .vjs。",
      "cs_script 没有模块加载器，发布产物必须是单文件。",
      "实体注册表按需重绑，调度器统一 tick，生命周期负责死亡与回合复活。",
      "Steam Workshop 以 Friends Only 演示 item 分发。",
    ],
    progress: [
      "v1.5.1 实验版：功能完成、自动验证通过",
      "真人验收与 Workshop 公开发布仍在门禁内",
      "已知限制：Dedicated Server 不支持、无寻路、玩家打 NPC 为简化伤害",
    ],
    repoUrl: "https://github.com/Aknpa-Kacyraho/cs2-npc-framework",
    demoUrl: null,
    demoLabel: "CS2 addon · 需要 Listen Server",
    featured: false,
    cover: null,
    overview: [
      "这是一个给 CS2 的轻量 NPC 框架，建立在原生 JavaScript 脚本系统 cs_script 上。",
      "开发者得到可运行的 NPC 运行时与行为注册；玩家和地图作者得到可直接加载的示例 addon。",
      "当前是实验版：Listen Server 已验证，Dedicated Server 不支持，真人验收与 Workshop 公开发布仍待完成。",
    ],
    screenshots: [],
  },
];

export const featuredProjects = projects.filter((project) => project.featured);
export const otherProjects = projects.filter((project) => !project.featured);

export function getProject(slug: string): Project | undefined {
  return projects.find((project) => project.slug === slug);
}
