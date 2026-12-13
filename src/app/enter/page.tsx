import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { EnterForm } from "@/components/auth/EnterForm";

export const dynamic = "force-dynamic";

export default async function EnterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const current = await getCurrentSession(await headers());
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const next =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : "/rooms";
  if (current) redirect(next);

  return (
    <main className="mx-auto grid min-h-screen w-full max-w-6xl place-items-center px-5 py-10">
      <div className="grid w-full gap-10 lg:grid-cols-[1fr_420px] lg:items-center">
        <section>
          <p className="text-xs tracking-[0.3em] text-brand">YOUJU · LOBBY</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight text-ink sm:text-5xl">
            先进房间，
            <br />
            再决定玩什么。
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-7 text-ink-muted">
            游客可以直接创建或加入房间；注册玩家拥有稳定身份，后续可以进入长期游戏。
          </p>
        </section>
        <EnterForm next={next} />
      </div>
    </main>
  );
}
