import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminUsersPanel } from "@/components/admin/AdminUsersPanel";
import { getCurrentSession } from "@/platform/auth/guards";
import { getAdminTotpState } from "@/platform/auth/totp";

export const dynamic = "force-dynamic";

export const metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminUsersPage() {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");
  if (current.user.role !== "ADMIN") notFound();

  const state = await getAdminTotpState(current.user.id);
  const enabled = state.enabled && state.verified;

  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-6">
        <p className="text-xs tracking-[0.3em] text-brand">YOUJU · ADMIN USERS</p>
        <h1 className="mt-3 text-3xl font-semibold text-ink sm:text-4xl">
          用户
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-muted">
          查看账号、调整角色与状态、撤销会话。封禁会立即删除该用户全部 Session。
        </p>
        <p className="mt-2 text-[15px] text-ink-muted">
          当前账号：<span className="break-all text-ink">{current.user.email}</span>
        </p>
      </header>

      {!enabled ? (
        <section className="rounded-2xl border border-brand/30 bg-brand/10 p-6">
          <h2 className="text-2xl font-medium text-ink">需要 TOTP 二次验证</h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            管理 API 要求已完成 TOTP 验证的 Session。请先在管理员安全页完成绑定和验证。
          </p>
          <Link
            href="/admin/security"
            className="mt-5 inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
          >
            前往管理员安全页
          </Link>
        </section>
      ) : (
        <AdminUsersPanel selfUserId={current.user.id} />
      )}

      <p className="mt-8 flex flex-wrap gap-4 text-[15px] text-ink-muted">
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          返回管理台
        </Link>
        <Link
          href="/admin/audit"
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          审计日志
        </Link>
        <Link
          href="/admin/invites"
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          邀请码
        </Link>
      </p>
    </main>
  );
}
