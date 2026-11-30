import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { FeedbackForm } from "@/components/feedback/FeedbackForm";
import { getCurrentSession } from "@/platform/auth/guards";

export const dynamic = "force-dynamic";

export const metadata = {
  robots: { index: false, follow: false },
};

function firstString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{
    gameType?: string | string[];
    gameId?: string | string[];
    roomCode?: string | string[];
    pagePath?: string | string[];
  }>;
}) {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");

  const params = await searchParams;
  const gameType = firstString(params.gameType).slice(0, 64);
  const gameId = firstString(params.gameId).slice(0, 64);
  const roomCode = firstString(params.roomCode).slice(0, 16);
  const pagePath = firstString(params.pagePath).slice(0, 200);
  const returnHref = gameId
    ? `/games/${encodeURIComponent(gameId)}`
    : roomCode
      ? `/rooms/${encodeURIComponent(roomCode)}`
      : "/rooms";

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-6">
        <p className="text-xs tracking-[0.3em] text-brand">YOUJU · FEEDBACK</p>
        <h1 className="mt-3 text-3xl font-semibold text-ink sm:text-4xl">
          反馈与建议
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-muted">
          遇到 Bug、觉得哪里不好玩，或想提玩法建议，直接写在这里。系统会自动带上当前对局信息，不需要你描述是哪一局。
        </p>
        <p className="mt-2 text-[13px] text-ink-muted">
          游客也可以提交；反馈只有管理员能查看。
        </p>
      </header>

      <FeedbackForm
        gameType={gameType}
        gameId={gameId}
        roomCode={roomCode}
        pagePath={pagePath}
        returnHref={returnHref}
        isAnonymous={current.user.isAnonymous}
      />

      <p className="mt-8 text-[15px] text-ink-muted">
        <Link
          href={returnHref}
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          返回{gameId ? "对局" : roomCode ? "房间" : "大厅"}
        </Link>
      </p>
    </main>
  );
}
