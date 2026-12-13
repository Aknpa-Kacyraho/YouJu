import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { GameStore } from "./game-store.mjs";
import { PAID_EXPEDITION, createNewSave } from "./game-core.mjs";

const dir = join(tmpdir(), `starfall-paid-${randomUUID()}`);
const file = join(dir, "test.db");
let now = 1_800_000_000_000;
const store = new GameStore({ file, now: () => now });

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function expectCode(fn, code, message) {
  try {
    fn();
  } catch (error) {
    assert(error.code === code, `${message}: expected ${code}, got ${error.code}`);
    return;
  }
  throw new Error(`${message}: expected ${code}, no error`);
}

const userId = "user-paid-1";
const playerId = "player-paid-1";
const state = createNewSave(now);
state.gold = 100_000;
store.seedPlayer({ userId, playerId, displayName: "星海测试", state });

function act(type, operationId = randomUUID()) {
  const action = { type };
  return store.applyGameAction({
    userId,
    operationId,
    actionType: type,
    requestHash: JSON.stringify(action),
    action,
    random: () => 0.5,
  });
}

const started = act("paidExpedition.start", "paid-start-1");
assert(started.state.gold === 80_000, "start costs 20k");
assert(started.state.paidExpedition.active, "start sets active");
assert(
  started.state.paidExpedition.active.endsAt ===
    now + PAID_EXPEDITION.durationHours * 60 * 60 * 1000,
  "two hour duration",
);

const replay = act("paidExpedition.start", "paid-start-1");
assert(replay.replay === true, "start replay");
assert(replay.state === undefined, "replay returns receipt result only");

expectCode(
  () => act("paidExpedition.claim"),
  "ACTION_REJECTED",
  "early claim rejected",
);

function finishOneRun() {
  act("paidExpedition.start");
  now += PAID_EXPEDITION.durationHours * 60 * 60 * 1000;
  return act("paidExpedition.claim");
}

// 第一轮已经在 80k 时开启，直接到期领取。
now += PAID_EXPEDITION.durationHours * 60 * 60 * 1000;
const firstClaim = act("paidExpedition.claim", "paid-claim-1");
assert(firstClaim.state.paidExpedition.tokens === 3, "claim gives 3 tokens");
assert(firstClaim.state.paidExpedition.active === null, "claim clears active");

const claimReplay = act("paidExpedition.claim", "paid-claim-1");
assert(claimReplay.replay === true, "claim replay");

// 再完成 3 轮，凑满 12 枚徽记。
finishOneRun();
finishOneRun();
const finalRun = finishOneRun();
assert(finalRun.state.paidExpedition.tokens === 12, "four runs give 12 tokens");

const exchanged = act("paidExpedition.exchange", "paid-exchange-1");
assert(
  exchanged.state.paidExpedition.collectibles.length === 1,
  "exchange adds collectible",
);
assert(exchanged.state.paidExpedition.tokens === 0, "exchange spends tokens");

expectCode(
  () => act("paidExpedition.exchange"),
  "ACTION_REJECTED",
  "no duplicate collectible",
);

// 活动结束后：不能新开、不能兑换；已经开始且完成的委托仍可领取。
const afterExchangeNow = now;
act("paidExpedition.start", "paid-after-end-start");
now = Date.parse(PAID_EXPEDITION.endsAt) + 1000;
const lateClaim = act("paidExpedition.claim", "paid-after-end-claim");
assert(lateClaim.state.paidExpedition.active === null, "after-end claim clears active");
assert(lateClaim.state.paidExpedition.tokens === 3, "after-end claim still pays tokens");

expectCode(
  () => act("paidExpedition.start"),
  "ACTION_REJECTED",
  "after-end start rejected",
);
expectCode(
  () => act("paidExpedition.exchange"),
  "ACTION_REJECTED",
  "after-end exchange rejected",
);
now = afterExchangeNow;

store.close();
rmSync(dir, { recursive: true, force: true });
console.log("paid-expedition tests passed");
