import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Gamepad2, Waves } from "lucide-react";
import { starfallGuild } from "@/content/starfall-guild";
import { icp, police } from "@/content/legal";
import { siteConfig } from "@/content/site";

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
          <Link
            href="/rooms"
            className="min-h-11 rounded-full border border-brand/30 bg-brand/10 px-4 py-2 text-[15px] text-brand transition-colors hover:bg-brand/15"
          >
            进入房间
          </Link>
        </div>
      </header>

      <section className="mt-16 max-w-3xl sm:mt-24">
        <p className="text-sm tracking-[0.28em] text-brand">BROWSER MULTIPLAYER</p>
        <h1 className="mt-5 font-display text-4xl font-semibold leading-tight text-ink sm:text-6xl">
          把朋友拉进
          <br />
          同一张桌子。
        </h1>
        <p className="mt-6 max-w-xl text-base leading-7 text-ink-muted sm:text-lg">
          游局是一个浏览器多人游戏平台。快速游戏实时开局，长期游戏仍在开发中。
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
                可体验
              </span>
            </div>
            <h2 className="mt-8 text-2xl font-medium text-ink">快速游戏</h2>
            <p className="mt-3 text-[15px] leading-6 text-ink-muted">
              2～6 人。《四子棋》《黑白棋》2 人经典对弈；《翻色棋》2–4 人翻色争夺；《炮术》2–4 人轮流开炮；《落槌》《同步》几分钟一局；《逆页酒馆》6 章原创剧情，每天回来读一章、和角色相处。
            </p>
            <p className="mt-8 text-xs text-ink-muted">进入房间即可开始</p>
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
                开发中
              </span>
            </div>
            <h2 className="mt-8 text-2xl font-medium text-ink">长期游戏</h2>
            <p className="mt-3 text-[15px] leading-6 text-ink-muted">
              4～20 人异步对局，每天提交有限行动，由管理员推进结算。
            </p>
            <p className="mt-8 text-xs text-ink-muted">开发中，暂未开放</p>
          </div>
        </article>
      </section>

      <section className="mt-6">
        {starfallGuild.url ? (
          <a
            href={starfallGuild.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group relative block overflow-hidden rounded-2xl border border-brand/25 bg-surface transition-colors hover:border-brand/45"
          >
            <div className="grid md:grid-cols-[1.15fr_0.85fr]">
              <div className="relative z-10 p-6 sm:p-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs text-brand">
                    独立游戏推荐
                  </span>
                  <span className="text-xs text-ink-muted">
                    常驻养成 · 独立存档
                  </span>
                </div>
                <h2 className="mt-4 font-display text-2xl text-ink sm:text-3xl">
                  {starfallGuild.name}
                </h2>
                <p className="mt-1 text-sm tracking-[0.2em] text-brand/80">
                  {starfallGuild.subtitle}
                </p>
                <p className="mt-4 max-w-lg text-[15px] leading-6 text-ink-muted">
                  {starfallGuild.description}
                </p>
                <span className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-5 text-sm text-brand transition-colors group-hover:bg-brand/15">
                  去公会看看
                  <ArrowRight className="size-4" aria-hidden="true" />
                </span>
              </div>
              <div className="relative min-h-[240px] md:min-h-[280px]">
                <Image
                  src={starfallGuild.image}
                  alt="星渡公会看板娘莉西亚"
                  fill
                  unoptimized
                  sizes="(max-width: 768px) 100vw, 420px"
                  className="object-cover object-[50%_10%]"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-surface/80 via-transparent to-transparent" />
              </div>
            </div>
          </a>
        ) : (
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-brand/30 bg-brand/10 px-2.5 py-1 text-xs text-brand">
                独立游戏推荐
              </span>
              <span className="text-xs text-ink-muted">即将开放</span>
            </div>
            <h2 className="mt-4 font-display text-2xl text-ink sm:text-3xl">
              {starfallGuild.name}
            </h2>
            <p className="mt-1 text-sm tracking-[0.2em] text-brand/80">
              {starfallGuild.subtitle}
            </p>
            <p className="mt-4 max-w-xl text-[15px] leading-6 text-ink-muted">
              {starfallGuild.description}
            </p>
          </div>
        )}
      </section>

      <footer className="mt-auto flex flex-col gap-3 border-t border-line/80 pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
        <p>游局 · 浏览器多人游戏</p>
        <div className="flex flex-wrap gap-4">
          <Link
            className="inline-flex min-h-11 items-center gap-1 text-sm transition-colors hover:text-brand"
            href="/rooms"
          >
            进入房间
          </Link>
          <a
            className="inline-flex min-h-11 items-center text-sm text-ink-muted transition-colors hover:text-brand"
            href={icp.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {icp.number}
          </a>
          <a
            className="inline-flex min-h-11 items-center text-sm text-ink-muted transition-colors hover:text-brand"
            href={police.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {police.number}
          </a>
          <a
            className="inline-flex min-h-11 items-center text-sm text-ink-muted transition-colors hover:text-brand"
            href={`${siteConfig.url}/privacy`}
          >
            隐私
          </a>
          <a
            className="inline-flex min-h-11 items-center text-sm text-ink-muted transition-colors hover:text-brand"
            href={`${siteConfig.url}/terms`}
          >
            条款
          </a>
        </div>
      </footer>
    </main>
  );
}
