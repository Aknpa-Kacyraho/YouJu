import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { GameStore } from "./game-store.mjs";
import { verifyExport } from "./verify-export.mjs";

const dir = join(tmpdir(), `starfall-export-${randomUUID()}`);
const dbFile = join(dir, "source.db");
const store = new GameStore({ file: dbFile });
store.ensurePlayer({
  userId: "user-export-1",
  playerId: "player-export-1",
  displayName: "导出测试",
});
store.applyGameAction({
  userId: "user-export-1",
  operationId: "export-op-1",
  actionType: "click.batch",
  requestHash: "hash-1",
  action: { type: "click.batch", count: 1 },
});
store.addLeaderboardScore({
  playerId: "player-export-1",
  displayName: "导出测试",
  week: "2027-01-11",
  score: 70,
});
store.close();

const result = verifyExport({ dbFile });
if (!result.ok) {
  console.error(JSON.stringify(result, null, 2));
  throw new Error("export round-trip mismatch");
}
if (result.counts.players !== 1) throw new Error("player count");
if (result.counts.operations !== 1) throw new Error("operation count");

try {
  rmSync(dir, { recursive: true, force: true });
} catch {
  // Windows 文件锁；临时目录交给系统清理。
}
console.log("export/import round-trip tests passed");
