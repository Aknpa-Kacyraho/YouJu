import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { getGameTypeForPage } from "@/platform/engine/game-view";
import { GameBoard } from "@/games/ui";

export const dynamic = "force-dynamic";

export default async function GamePage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");
  const { gameId } = await params;
  const gameType = await getGameTypeForPage(gameId);
  if (!gameType) notFound();

  return <GameBoard gameType={gameType} gameId={gameId} />;
}
