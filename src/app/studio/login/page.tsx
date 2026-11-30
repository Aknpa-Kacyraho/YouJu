import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { StudioLoginForm } from "@/components/studio/studio-login-form";
import { getStudioSession } from "@/platform/auth/studio-guards";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Studio 登录",
  robots: { index: false, follow: false },
};

export default async function StudioLoginPage() {
  const current = await getStudioSession(await headers());
  if (current) redirect("/studio");

  return (
    <main className="mx-auto grid min-h-screen w-full max-w-md place-items-center px-5 py-10">
      <div className="w-full">
        <p className="text-xs tracking-[0.3em] text-brand">
          KACYRAHO · STUDIO
        </p>
        <h1 className="mt-4 font-display text-3xl font-semibold text-ink">
          内容管理
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-ink-muted">
          只允许管理员账号 + TOTP。登录状态仅作用于根域 Studio，不会改变游局登录。
        </p>
        <div className="mt-8">
          <StudioLoginForm />
        </div>
      </div>
    </main>
  );
}
