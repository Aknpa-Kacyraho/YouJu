import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { GameStore } from "./game-store.mjs";
import { cleanupOperations } from "./cleanup-operations.mjs";

const dir = join(tmpdir(), `starfall-ops-${randomUUID()}`);
const store = new GameStore({ file: join(dir, "test.db"), now: () => 1_800_000_000_000 });
store.ensurePlayer({
  userId: "user-ops-1",
  playerId: "player-ops-1",
  displayName: "清理测试",
});

// 三个不同 operationId，全部写入 operations + receipts。
for (let i = 0; i < 3; i += 1) {
  store.applyGameAction({
    userId: "user-ops-1",
    operationId: `ops-${i}`,
    actionType: "profile.rename",
    requestHash: `hash-${i}`,
    action: { type: "profile.rename", name: `名字${i}` },
  });
}
const before = store.db.prepare("SELECT COUNT(*) AS c FROM operations").get().c;
const receiptBefore = store.db
  .prepare("SELECT COUNT(*) AS c FROM action_receipts")
  .get().c;
if (before !== 3 || receiptBefore !== 3) throw new Error("initial counts");

// 删除 operations 后，receipt 仍应让重放返回原结果。
store.db.prepare("DELETE FROM operations").run();
const replay = store.applyGameAction({
  userId: "user-ops-1",
  operationId: "ops-0",
  actionType: "profile.rename",
  requestHash: "hash-0",
  action: { type: "profile.rename", name: "名字0" },
});
if (!replay.replay) throw new Error("receipt did not preserve idempotency");

const dry = cleanupOperations({ dbFile: join(dir, "test.db"), apply: false });
if (!dry.dryRun || dry.before !== 0) throw new Error("dry run");
store.close();

rmSync(dir, { recursive: true, force: true });
console.log("operations cleanup tests passed");
