import Link from "next/link";
import {
  ArrowUpRight,
  Database,
  Gamepad2,
  Radio,
  ShieldCheck,
  Waves,
} from "lucide-react";

const statusItems = [
  {
    icon: Database,
    label: "SQLite + Prisma 7",
    value: "迁移与 JSON 验证中",
    tone: "text-brand",
  },
  {
    icon: Radio,
    label: "SSE 通道",
    value: "开发环境冒烟测试",
    tone: "text-islands",
  },
  {
    icon: ShieldCheck,
    label: "服务器权威",
    value: "按玩家投影，不信任客户端",
    tone: "text-success",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8 sm:py-10">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl border border-brand/30 bg-brand/10">
            <Gamepad2 className="size-5 text-brand" aria-hidden="true" />
          </div>
          <div>
            <p className="font-display text-xl font-semibold tracking-[0.18em] text-ink">
              游局
            </p>
            <p className="text-xs tracking-[0.32em] text-ink-muted">YOUJU</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full border border-brand/25 bg-brand/10 px-3 py-1 text-xs text-brand sm:inline">
            P1 · 房间测试
          </span>
          <Link
            href="/rooms"
            className="min-h-10 rounded-full border border-brand/30 bg-brand/10 px-4 py-2 text-sm text-brand transition-colors hover:bg-brand/15"
          >
            进入房间
          </Link>
        </div>
      </header>

      <section className="mt-16 max-w-3xl sm:mt-24">
        <p className="text-sm tracking-[0.28em] text-brand">BROWSER MULTIPLAYER</p>
        <h1 className="mt-5 font-display text-4xl leading-tight text-ink sm:text-6xl">
          把朋友拉进
          <br />
          同一张桌子。
        </h1>
        <p className="mt-6 max-w-xl text-base leading-7 text-ink-muted sm:text-lg">
          游局是一个浏览器多人游戏平台。快速游戏实时开局，长期游戏每天推进。
          不需要下载客户端，只需要一个房间码。
        </p>
      </section>

      <section className="mt-12 grid gap-4 sm:mt-16 md:grid-cols-2">
        <article className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <div className="absolute -right-16 -top-16 size-48 rounded-full bg-cipher/10 blur-3xl" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <div className="grid size-11 place-items-center rounded-xl border border-cipher/30 bg-cipher/10">
                <Gamepad2 className="size-5 text-cipher" aria-hidden="true" />
              </div>
              <span className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-muted">
                计划中
              </span>
            </div>
            <h2 className="mt-8 font-display text-2xl text-ink">快速游戏</h2>
            <p className="mt-3 text-sm leading-6 text-ink-muted">
              4～8 人实时开局，几分钟一局。密令将作为第一款正式游戏。
            </p>
            <p className="mt-8 text-xs text-ink-muted">示例游戏将在 P2 上线</p>
          </div>
        </article>

        <article className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <div className="absolute -right-16 -top-16 size-48 rounded-full bg-islands/10 blur-3xl" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <div className="grid size-11 place-items-center rounded-xl border border-islands/30 bg-islands/10">
                <Waves className="size-5 text-islands" aria-hidden="true" />
              </div>
              <span className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-muted">
                计划中
              </span>
            </div>
            <h2 className="mt-8 font-display text-2xl text-ink">长期游戏</h2>
            <p className="mt-3 text-sm leading-6 text-ink-muted">
              4～20 人异步对局，每天提交有限行动，由管理员手动推进结算。
            </p>
            <p className="mt-8 text-xs text-ink-muted">示例游戏将在 P3 上线</p>
          </div>
        </article>
      </section>

      <section className="mt-10 grid gap-3 sm:grid-cols-3">
        {statusItems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-xl border border-line bg-surface/70 p-4"
            >
              <div className="flex items-center gap-2">
                <Icon className={`size-4 ${item.tone}`} aria-hidden="true" />
                <p className="text-sm font-medium text-ink">{item.label}</p>
              </div>
              <p className="mt-2 text-xs leading-5 text-ink-muted">{item.value}</p>
            </div>
          );
        })}
      </section>

      <footer className="mt-auto flex flex-col gap-3 border-t border-line/80 pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
        <p>游局 · 第一阶段技术基座</p>
        <div className="flex flex-wrap gap-4">
          <a
            className="inline-flex items-center gap-1 transition-colors hover:text-brand"
            href="/api/health"
          >
            健康检查
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </a>
          <a
            className="inline-flex items-center gap-1 transition-colors hover:text-brand"
            href="/api/dev/sse"
          >
            SSE 冒烟测试
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </main>
  );
}
