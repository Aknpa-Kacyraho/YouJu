import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { getAdminTotpState } from "@/platform/auth/totp";

export const dynamic = "force-dynamic";

export const metadata = {
  robots: { index: false, follow: false },
};

const entries = [
  {
    href: "/admin/security",
    title: "二次验证",
    description: "绑定 TOTP、查看恢复码说明。所有管理操作都要求已验证的 Session。",
    requiresTotp: false,
  },
  {
    href: "/admin/invites",
    title: "邀请码",
    description: "创建、复制、撤销注册邀请码；查看使用次数与兑换记录。",
    requiresTotp: true,
  },
  {
    href: "/admin/users",
    title: "用户",
    description: "查看账号、调整角色与状态、撤销会话。",
    requiresTotp: true,
  },
  {
    href: "/admin/audit",
    title: "审计日志",
    description: "只读查看邀请码、用户、长期游戏与结算操作记录。",
    requiresTotp: true,
  },
  {
    href: "/admin/games",
    title: "长期游戏",
    description: "查看长期游戏状态，暂停/恢复、锁定当前日并生成结算预览。",
    requiresTotp: true,
  },
  {
    href: "/admin/feedback",
    title: "玩家反馈",
    description: "只读查看玩家提交的 Bug、玩法建议与其他反馈。",
    requiresTotp: true,
  },
] as const;

export default async function AdminHomePage() {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");
  if (current.user.role !== "ADMIN") notFound();

  const state = await getAdminTotpState(current.user.id);
  const enabled = state.enabled && state.verified;

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-8">
        <p className="text-xs tracking-[0.3em] text-brand">YOUJU · ADMIN</p>
        <h1 className="mt-3 text-3xl font-semibold text-ink sm:text-4xl">
          管理台
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-7 text-ink-muted">
          管理操作要求管理员身份与 TOTP 二次验证。未绑定前只能访问安全页。
        </p>
        <p className="mt-2 text-[15px] text-ink-muted">
          当前账号：<span className="break-all text-ink">{current.user.email}</span>
        </p>
      </header>

      {!enabled ? (
        <section className="mb-6 rounded-2xl border border-brand/30 bg-brand/10 p-5">
          <h2 className="text-xl font-medium text-ink">需要 TOTP 二次验证</h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            完成绑定和验证后，邀请码与反馈页面才会开放。
          </p>
          <Link
            href="/admin/security"
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
          >
            前往管理员安全页
          </Link>
        </section>
      ) : null}

      <div className="space-y-3">
        {entries.map((entry) => {
          const locked = entry.requiresTotp && !enabled;
          return (
            <section
              key={entry.href}
              className="rounded-2xl border border-line bg-surface p-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-medium text-ink">{entry.title}</h2>
                <span className="text-xs text-ink-muted">
                  {locked
                    ? "需 TOTP"
                    : entry.requiresTotp
                      ? "已验证"
                      : "随时可用"}
                </span>
              </div>
              <p className="mt-2 text-[15px] leading-6 text-ink-muted">
                {entry.description}
              </p>
              <Link
                href={entry.href}
                className="mt-4 inline-flex min-h-11 items-center text-[15px] text-brand hover:underline"
              >
                {locked ? "先完成验证" : "进入"}
              </Link>
            </section>
          );
        })}
      </div>

      <p className="mt-8 flex flex-wrap gap-4 text-[15px] text-ink-muted">
        <Link href="/rooms" className="inline-flex min-h-11 items-center text-brand hover:underline">
          返回房间
        </Link>
      </p>
    </main>
  );
}
