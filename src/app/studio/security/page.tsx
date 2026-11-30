import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminSecurityPanel } from "@/components/admin/AdminSecurityPanel";
import { ROLE } from "@/platform/auth/constants";
import { getStudioSession } from "@/platform/auth/studio-guards";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "安全设置",
  robots: { index: false, follow: false },
};

export default async function StudioSecurityPage() {
  const current = await getStudioSession(await headers());
  if (!current) redirect("/studio/login");
  if (current.user.role !== ROLE.ADMIN) notFound();

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-10 sm:px-8">
      <Link
        href="/studio"
        className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-ink"
      >
        返回 Studio
      </Link>
      <h1 className="mt-4 text-3xl font-semibold text-ink">安全设置</h1>
      <p className="mt-3 text-[15px] leading-7 text-ink-muted">
        绑定 TOTP 后，Studio 管理 API 才会开放。TOTP secret 与恢复码只显示一次。
      </p>
      <div className="mt-8">
        <AdminSecurityPanel
          enabled={current.user.twoFactorEnabled}
          email={current.user.email}
          basePath="/studio/api/auth"
        />
      </div>
    </main>
  );
}
