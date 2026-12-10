import Link from "next/link";
import { ArtilleryBoard } from "./artillery/ui/ArtilleryBoard";
import { AtaxxBoard } from "./ataxx/ui/AtaxxBoard";
import { AuctionBoard } from "./auction/ui/AuctionBoard";
import { CatMouseBoard } from "./cat-mouse/ui/CatMouseBoard";
import { ConnectFourBoard } from "./connect-four/ui/ConnectFourBoard";
import { CoopStationBoard } from "./coop-station/ui/CoopStationBoard";
import { ReversiBoard } from "./reversi/ui/ReversiBoard";
import { DemoQuickBoard } from "./demo-quick/ui/DemoQuickBoard";
import { ReverseTavernBoard } from "./reverse-tavern/ui/ReverseTavernBoard";
import { TavernBoard } from "./hinoti-tavern/ui/TavernBoard";
import { SyncBoard } from "./sync/ui/SyncBoard";

function UnsupportedGameBoard({ gameId }: { gameId: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-semibold text-ink">该游戏暂无界面</h1>
      <p className="mt-3 text-[15px] text-ink-muted">
        对局 {gameId} 已创建，但当前版本没有为它提供可用的游戏界面。
      </p>
      <Link
        href="/rooms"
        className="mt-8 min-h-11 rounded-full border border-brand/30 bg-brand/10 px-5 text-[15px] leading-[44px] text-brand"
      >
        返回房间入口
      </Link>
    </main>
  );
}

export function GameBoard({
  gameType,
  gameId,
}: {
  gameType: string;
  gameId: string;
}) {
  switch (gameType) {
    case "connect-four":
      return <ConnectFourBoard gameId={gameId} />;
    case "reversi":
      return <ReversiBoard gameId={gameId} />;
    case "ataxx":
      return <AtaxxBoard gameId={gameId} />;
    case "artillery":
      return <ArtilleryBoard gameId={gameId} />;
    case "cat-mouse":
      return <CatMouseBoard gameId={gameId} />;
    case "sync":
      return <SyncBoard gameId={gameId} />;
    case "auction":
      return <AuctionBoard gameId={gameId} />;
    case "reverse-tavern":
      return <ReverseTavernBoard gameId={gameId} />;
    case "hinoti-tavern":
      return <TavernBoard gameId={gameId} />;
    case "coop-station":
      return <CoopStationBoard gameId={gameId} />;
    case "demo-quick":
      return <DemoQuickBoard gameId={gameId} />;
    default:
      return <UnsupportedGameBoard gameId={gameId} />;
  }
}
