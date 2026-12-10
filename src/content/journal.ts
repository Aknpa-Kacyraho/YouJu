export type JournalCategory = "site" | "content" | "fix" | "dev";

export const journalCategories: Array<{ id: JournalCategory; label: string }> = [
  { id: "site", label: "站点" },
  { id: "content", label: "内容" },
  { id: "fix", label: "修复" },
  { id: "dev", label: "开发" },
];

export interface JournalEntry {
  slug: string;
  title: string;
  date: string;
  category: JournalCategory;
  summary: string;
  body: string[];
}

// 没有 Studio posts.json 时作为公开站的真实初始记录。
export const journalEntries: JournalEntry[] = [
  {
    slug: "youju-reverse-page-tavern-2026-12-08",
    title: "《逆页酒馆》第一切片",
    date: "2026-12-08",
    category: "dev",
    summary:
      "2–4 人、6 章异步剧情：每天读一章雾栖市调查记录，与一名角色独处，再共同决定如何面对地图上不存在的房间。",
    body: [
      "《逆页酒馆》是游局原创剧情向多人游戏的第一切片：雾栖市建在废弃的地下交通遗址上，官方地图会定期少掉一条路，而被删掉的路会在「逆页层」里重新出现。",
      "玩家是空间学院的临时外勤调查员，暂住在旧城区的逆页酒馆。每天读一章公共剧情，选择与久世凛、雨宫澄、白石千景或早乙女律中的一人独处，再对公共事件投出自己的立场。",
      "全员提交后统一结算，进入下一章；私人场景、关系与线索只对本人可见，公共剧情由所有人共享。第一切片共 6 章，从十三号房间一路写到酒馆从城市地图上消失。",
      "长线剧情对局不会因为单人离线或长时间无行动自动结束；但所有玩家都退出 5 分钟后，房间会自动结束并关闭。玩家可以短暂离开后回来继续；故事正式结束或管理员处理时也会终止。",
    ],
  },
  {
    slug: "youju-auction-practice-2026-12-06",
    title: "《落槌》练习模式",
    date: "2026-12-06",
    category: "dev",
    summary:
      "没有朋友在线时，可以先和机器人练习一局 2 人《落槌》。",
    body: [
      "房间入口新增“练习《落槌》”：创建一个真人和系统机器人的 2 人练习局，不用凑人。",
      "机器人只使用公开估值和自己的私有情报出价，不会读取真实价值；练习局不进入赛后评价统计。",
      "练习局仍然是服务器权威的完整对局，可以认输、自动清理，也可以用来熟悉暗标、揭晓和资金管理。",
    ],
  },
  {
    slug: "youju-auction-feedback-2026-12-06",
    title: "《落槌》上手引导与赛后评价",
    date: "2026-12-06",
    category: "dev",
    summary:
      "新增 60 秒上手引导和一键赛后评价，用真实双人反馈决定下一步。",
    body: [
      "《落槌》首次进入第 1 轮时会显示四步引导：藏品估值、同时暗标、价高者得、资金与合约；可随时跳过，每个对局只显示一次。",
      "对局结束后，两名玩家可以各自点击“好玩 / 一般 / 不好玩”，反馈会关联到具体对局；也可以补充一句。",
      "这次没有改 2 人规则和资金参数；机器人模拟显示 10–20 现金方案会导致大量平局流拍，先保留原版作为对照。",
      "下一步只收集真实双人对局反馈，不再在没有数据时继续堆规则。",
    ],
  },
  {
    slug: "youju-lifecycle-2026-12-06",
    title: "对局生命周期修复与游戏阵容调整",
    date: "2026-12-06",
    category: "fix",
    summary:
      "对局可认输、可自动清理；共谋/猫鼠归档；落槌开放 2 人模式。",
    body: [
      "对局中新增认输/放弃：2 人竞技判对手获胜，合作局与多人局取消；房间与对局同步结束，不再永久挂在“我的对局”。",
      "全员离线 5 分钟或长时间无行动会自动结束；服务启动后保留重连宽限期。",
      "《共谋》《猫鼠》从快速游戏列表归档，保留历史对局与代码；主推《落槌》与《同步》。",
      "《落槌》支持 2 人开局，先用同一套暗标规则验证双人局是否成立。",
    ],
  },
  {
    slug: "youju-games-2026-12-05",
    title: "游局新增《猫鼠》《同步》《落槌》",
    date: "2026-12-05",
    category: "dev",
    summary:
      "三款新快速游戏上线，同时行动能力落地；游局现有四款正式游戏。",
    body: [
      "游局新增三款快速游戏：《猫鼠》2 人非对称追逃、《同步》3–4 人同时规划、《落槌》3–6 人暗标拍卖。",
      "平台新增“同时行动”：所有人提交后才能统一结算，提交内容在结算前不会泄露给对手。",
      "现有正式游戏：共谋（2p 合作）、猫鼠（2p 对抗）、同步（3–4p）、落槌（3–6p）；暗牌竞速仍为演示局。",
      "生产版本 0.1.33；同时行动的上线版本为 0.1.29，猫鼠/同步/落槌分别随后接入。",
    ],
  },
  {
    slug: "youju-live-2026-12-05",
    title: "游局公开开放",
    date: "2026-12-05",
    category: "site",
    summary:
      "play.kacyraho.site 从 404 切换为公开可玩，根域加入游局入口。",
    body: [
      "2026-12-05，play.kacyraho.site 正式公开开放：Caddy 反代到游局应用，公网可访问。",
      "开放前完成了独立恢复演练、受控生产 UI 双人对局和完整失败/胜利终局验证。",
      "根域页脚与页头加入游局入口；公安备案号与 ICP 备案号同步展示。",
    ],
  },
  {
    slug: "site-projects-2026-12-05",
    title: "项目页更新：新增两个 GitHub 项目",
    date: "2026-12-05",
    category: "content",
    summary:
      "补上 Team Orchestrator 与 CS2 NPC Framework，并更新游局的项目状态。",
    body: [
      "项目页新增 Team Orchestrator（OpenCode 1+N 多 agent 团队 skill，MIT）与 CS2 NPC Framework（基于 cs_script 的 NPC 框架）。",
      "游局项目状态更新为已公开开放，并列出当前四款快速游戏。",
      "GitHub 主页目前有 6 个公开仓库；项目页不再遗漏新仓库。",
    ],
  },
  {
    slug: "police-filing-2026-12-05",
    title: "公安联网备案通过",
    date: "2026-12-05",
    category: "site",
    summary:
      "网站完成公安联网备案，备案号川公网安备51130202000678号，页脚已补充查询入口。",
    body: [
      "2026-12-05，kacyraho.site 的公安联网备案通过，公安备案号为川公网安备51130202000678号。",
      "页脚已加入公安备案号与全国互联网安全管理服务平台查询链接；ICP 备案号同步更新为蜀ICP备2026076032号-1。",
      "备案门禁已完成，游局的公开开放验收继续进行。",
    ],
  },
  {
    slug: "icp-filing-2026-11-30",
    title: "个人网站完成 ICP 备案",
    date: "2026-11-30",
    category: "site",
    summary: "kacyraho.site 获得蜀ICP备2026076032号，备案信息已加入网站页脚。",
    body: [
      "2026-11-30，kacyraho.site 的 ICP 备案通过，备案号为蜀ICP备2026076032号。",
      "根域页脚已加入备案号与工信部备案查询链接；游局页脚也会在 play 开放后显示同一备案号。",
      "公安联网备案仍在审核中，通过后会补充公安备案号。",
    ],
  },
  {
    slug: "youju-0-1-22",
    title: "游局生产版本更新至 0.1.22",
    date: "2026-11-30",
    category: "dev",
    summary: "根域页脚上线 ICP 备案号；生产镜像 0.1.22 健康，play 仍保持关闭。",
    body: [
      "游局生产镜像更新到 0.1.22，根域个人站页脚显示 ICP 备案号。",
      "本次更新只涉及页脚展示，没有修改 play 入口、Caddy、DNS 或数据库。play.kacyraho.site 仍按计划保持 404。",
      "回滚镜像为 0.1.21。",
    ],
  },
  {
    slug: "studio-media-m2",
    title: "Studio 媒体库 M2 上线，验收进行中",
    date: "2026-11-29",
    category: "dev",
    summary: "媒体上传、索引、公开读取与备份纳入已完成；真实管理员上传和恢复验收仍待完成。",
    body: [
      "个人站 Studio 的媒体库 M2 已上线：支持 JPEG/PNG/WebP 上传、媒体索引、公开读取，以及 Games/Music 引用。",
      "媒体文件已纳入每日 Studio 备份。",
      "当前仍处于生产验收阶段：真实管理员上传、首次含媒体快照和 VPS 外 age identity 恢复尚未完成。",
    ],
  },
];

export function getJournalEntry(slug: string): JournalEntry | undefined {
  return journalEntries.find((entry) => entry.slug === slug);
}
