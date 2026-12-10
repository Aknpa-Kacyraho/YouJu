import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { RoomForms } from "@/components/rooms/RoomForms";

export const dynamic = "force-dynamic";

export default async function RoomsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");
  const { notice } = await searchParams;
  const showGuestNameNotice = notice === "guest-name-unsaved";

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-8">
        <p className="text-xs tracking-[0.3em] text-brand">YOUJU · ROOMS</p>
        <h1 className="mt-3 text-4xl font-semibold text-ink">房间入口</h1>
        <p className="mt-3 text-[15px] text-ink-muted">
          创建一个 Lobby，或输入朋友分享的邀请码。
        </p>
        {current.user.role === "ADMIN" ? (
          <p className="mt-4 text-[15px] text-ink-muted">
            <Link
              href="/admin"
              className="text-brand hover:underline"
            >
              管理台
            </Link>
            <span className="ml-2">管理操作需要 TOTP 二次验证。</span>
          </p>
        ) : null}
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-ink-muted">
          <Link
            href="/me"
            className="inline-flex min-h-11 items-center text-brand hover:underline"
          >
            我的对局
          </Link>
          <Link
            href="/leaderboard"
            className="inline-flex min-h-11 items-center text-brand hover:underline"
          >
            总排行榜
          </Link>
          <Link
            href="/feedback"
            className="inline-flex min-h-11 items-center text-brand hover:underline"
          >
            反馈与建议
          </Link>
          <span>查看历史对局，或遇到 Bug/想提玩法建议时告诉我们。</span>
        </p>
      </header>
      {showGuestNameNotice ? (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] text-brand"
        >
          <p className="min-w-0 max-w-2xl break-words leading-6">
            游客已创建，但昵称未保存；当前使用临时昵称，不影响进入房间。
          </p>
          <Link
            href="/rooms"
            className="inline-flex min-h-11 shrink-0 items-center text-brand underline underline-offset-2"
          >
            知道了
          </Link>
        </div>
      ) : null}
      <RoomForms displayName={current.user.name} />
    </main>
  );
}
