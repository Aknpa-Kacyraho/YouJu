import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { RoomForms } from "@/components/rooms/RoomForms";

export const dynamic = "force-dynamic";

export default async function RoomsPage() {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-8">
        <p className="text-xs tracking-[0.3em] text-brand">YOUJU · ROOMS</p>
        <h1 className="mt-3 font-display text-4xl text-ink">房间入口</h1>
        <p className="mt-3 text-sm text-ink-muted">
          创建一个 Lobby，或输入朋友分享的邀请码。
        </p>
      </header>
      <RoomForms displayName={current.user.name} />
    </main>
  );
}
