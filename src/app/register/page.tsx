import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const current = await getCurrentSession(await headers());
  if (current) redirect("/rooms");

  return (
    <main className="mx-auto grid min-h-screen w-full max-w-6xl place-items-center px-5 py-10">
      <div className="grid w-full gap-10 lg:grid-cols-[1fr_420px] lg:items-center">
        <section>
          <p className="text-xs tracking-[0.3em] text-brand">INVITE ONLY</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight text-ink sm:text-5xl">
            拿到邀请码，
            <br />
            成为常驻玩家。
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-7 text-ink-muted">
            当前采取邀请制注册。注册后可参与长期游戏；快速游戏仍然对游客开放。
          </p>
        </section>
        <RegisterForm />
      </div>
    </main>
  );
}
