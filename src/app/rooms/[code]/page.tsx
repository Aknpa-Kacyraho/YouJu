import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { RoomLobby } from "@/components/rooms/RoomLobby";

export const dynamic = "force-dynamic";

export default async function RoomLobbyPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");
  const { code } = await params;

  return <RoomLobby code={code} currentUserId={current.user.id} />;
}
