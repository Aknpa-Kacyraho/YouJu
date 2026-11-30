import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminSecurityPanel } from "@/components/admin/AdminSecurityPanel";
import { getCurrentSession } from "@/platform/auth/guards";
import { getAdminTotpState } from "@/platform/auth/totp";

export const dynamic = "force-dynamic";

export const metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminSecurityPage() {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");

  // 独立的管理员身份检查：允许未绑定 TOTP，但必须是 ACTIVE + ADMIN。
  if (current.user.role !== "ADMIN") notFound();

  const state = await getAdminTotpState(current.user.id);
  const enabled = state.enabled && state.verified;

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-8">
        <p className="text-xs tracking-[0.3em] text-brand">
          YOUJU · ADMIN SECURITY
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-ink sm:text-4xl">
          管理员二次验证
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-7 text-ink-muted">
          管理操作要求 TOTP 二次验证。未绑定前只能访问本页，所有管理 API
          都会被服务端拒绝。
        </p>
        <p className="mt-2 text-[15px] text-ink-muted">
          当前账号：<span className="break-all text-ink">{current.user.email}</span>
        </p>
      </header>

      <AdminSecurityPanel enabled={enabled} email={current.user.email} />

      <p className="mt-8 flex flex-wrap gap-4 text-[15px] text-ink-muted">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          返回管理台
        </Link>
        <Link
          href="/rooms"
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          返回房间
        </Link>
        {enabled ? (
          <Link
            href="/admin/invites"
            className="inline-flex min-h-11 items-center text-brand hover:underline"
          >
            邀请码
          </Link>
        ) : null}
        {enabled ? (
          <Link
            href="/admin/feedback"
            className="inline-flex min-h-11 items-center text-brand hover:underline"
          >
            查看玩家反馈
          </Link>
        ) : null}
      </p>
    </main>
  );
}
