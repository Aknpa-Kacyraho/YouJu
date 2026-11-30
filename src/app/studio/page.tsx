import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { StudioLogoutButton } from "@/components/studio/studio-logout-button";
import { getStudioSession } from "@/platform/auth/studio-guards";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Studio",
  robots: { index: false, follow: false },
};

const entries = [
  {
    title: "游戏",
    description: "新增、修改游戏条目、评分与截图。",
    href: "/studio/games",
  },
  {
    title: "更新日志",
    description: "发布站点、内容与开发变更记录。",
    href: "/studio/posts",
  },
  {
    title: "音乐",
    description: "维护曲目、封面、Apple Music 链接与顺序。",
    href: "/studio/music",
  },
  {
    title: "媒体",
    description: "上传封面、查看媒体库与引用状态。",
    href: "/studio/media",
  },
] as const;

export default async function StudioPage() {
  const current = await getStudioSession(await headers());
  if (!current) redirect("/studio/login");

  const ready = current.user.role === "ADMIN" && current.user.twoFactorEnabled;

  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="text-xs tracking-[0.3em] text-brand">
            KACYRAHO · STUDIO
          </p>
          <h1 className="mt-3 text-3xl font-semibold text-ink">内容管理</h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            当前账号：<span className="break-all text-ink">{current.user.email}</span>
          </p>
        </div>
        <StudioLogoutButton />
      </header>

      {!ready ? (
        <section className="mt-8 rounded-2xl border border-danger/30 bg-danger/5 p-5">
          <h2 className="text-lg font-medium text-ink">权限不足</h2>
          <p className="mt-2 text-[15px] leading-7 text-ink-muted">
            Studio 只允许 ADMIN 且已完成 TOTP 二次验证的账号。请先在管理员账号上完成
            TOTP 绑定。
          </p>
          <Link
            href="/studio/security"
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
          >
            去绑定 TOTP
          </Link>
        </section>
      ) : (
        <>
          <section className="mt-8 rounded-2xl border border-brand/30 bg-brand/10 p-5">
            <p className="text-sm font-medium text-brand">认证已通过</p>
            <p className="mt-2 text-[15px] leading-7 text-ink-muted">
              根域 Studio 会话已建立，且账号满足 ADMIN + TOTP。下一步接入内容 CRUD
              与图片上传。
            </p>
            <Link
              href="/studio/security"
              className="mt-3 inline-flex min-h-11 items-center text-sm text-brand hover:underline"
            >
              安全设置
            </Link>
          </section>

          <section className="mt-8 grid gap-4 sm:grid-cols-3">
            {entries.map((entry) => {
              const body = (
                <>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">
                    OPEN
                  </p>
                  <h2 className="mt-2 text-lg font-medium text-ink">
                    {entry.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-ink-muted">
                    {entry.description}
                  </p>
                </>
              );

              return (
                <Link
                  key={entry.title}
                  href={entry.href}
                  className="rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand/40"
                >
                  {body}
                </Link>
              );
            })}
          </section>
        </>
      )}
    </main>
  );
}
