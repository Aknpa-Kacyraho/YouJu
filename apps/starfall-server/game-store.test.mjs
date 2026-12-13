import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { GameStore } from "./game-store.mjs";

const dir = join(tmpdir(), `starfall-store-${randomUUID()}`);
const file = join(dir, "test.db");
const fixedNow = 1_800_000_000_000;
const store = new GameStore({ file, now: () => fixedNow });

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function requestHash(action) {
  return JSON.stringify(action);
}

const userId = "user-test-1";
const playerId = "player-test-1";

const created = store.ensurePlayer({
  userId,
  playerId,
  displayName: "测试团长",
});
assert(created && created.revision === 1, "ensurePlayer should create revision 1");
assert(created.state.gold === 1200, "new save gold");
assert(created.state.contracts === 100, "new save contracts");

const buyAction = { type: "item.buy", itemId: "hall" };
const bought = store.applyGameAction({
  userId,
  operationId: randomUUID(),
  actionType: buyAction.type,
  requestHash: requestHash(buyAction),
  action: buyAction,
});
assert(bought.revision === 2, "buy should bump revision");
assert(bought.state.items.hall === 0, "buy should own hall");

const clickAction = { type: "click.batch", count: 1 };
const firstClick = store.applyGameAction({
  userId,
  operationId: "fixed-operation",
  actionType: clickAction.type,
  requestHash: requestHash(clickAction),
  action: clickAction,
});
assert(firstClick.replay === false, "first operation executes");
const replayAgain = store.applyGameAction({
  userId,
  operationId: "fixed-operation",
  actionType: clickAction.type,
  requestHash: requestHash(clickAction),
  action: clickAction,
});
assert(replayAgain.replay === true, "same operation should replay");

let conflict = false;
try {
  store.applyGameAction({
    userId,
    operationId: "fixed-operation",
    actionType: clickAction.type,
    requestHash: "different",
    action: clickAction,
  });
} catch (error) {
  conflict = error.code === "OPERATION_CONFLICT";
}
assert(conflict, "same operation with different hash should conflict");

const pullAction = { type: "gacha.pull", bannerId: "standard", count: 10 };
const pulled = store.applyGameAction({
  userId,
  operationId: randomUUID(),
  actionType: pullAction.type,
  requestHash: requestHash(pullAction),
  action: pullAction,
});
assert(pulled.state.contracts === 0, "ten pull costs 100");
assert(Array.isArray(pulled.result.result.results), "pull results");
assert(pulled.result.result.results.length === 10, "pull ten results");

const job = store.createMigrationJob({
  userId: "user-import",
  source: "account-cloud",
  sourceFingerprint: "sha256:test",
});
assert(job.status === "PENDING", "migration starts pending");
const imported = store.commitImport({
  userId: "user-import",
  playerId: "player-import",
  displayName: "导入玩家",
  state: created.state,
  source: "account-cloud",
  sourceFingerprint: "sha256:test",
});
assert(imported.revision === 1, "import revision");
assert(
  store.getMigrationJob("user-import").status === "IMPORTED",
  "migration imported",
);
store.markCleanupPending("user-import");
store.ackCleanup("user-import");
assert(
  store.getMigrationJob("user-import").status === "COMPLETED",
  "migration completed",
);

store.addLeaderboardScore({
  playerId,
  displayName: "测试团长",
  week: "2027-01-11",
  score: 70,
});
store.addLeaderboardScore({
  playerId,
  displayName: "测试团长",
  week: "2027-01-11",
  score: 30,
});
const board = store.getLeaderboard("2027-01-11");
assert(board.progress === 100, "weekly progress accumulates");
assert(board.weekly[0].display_name === "测试团长", "leaderboard name join");

store.close();
rmSync(dir, { recursive: true, force: true });
console.log("game-store tests passed");
