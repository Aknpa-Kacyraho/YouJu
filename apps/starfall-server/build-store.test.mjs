import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { BUILD_PROJECT, GameStore } from "./game-store.mjs";
import { createNewSave } from "./game-core.mjs";

const dir = join(tmpdir(), `starfall-build-${randomUUID()}`);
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

function makePlayer(index) {
  const userId = `user-build-${index}`;
  const playerId = `player-build-${index}`;
  const state = createNewSave(now);
  state.gold = 1_000_000;
  store.seedPlayer({
    userId,
    playerId,
    displayName: `建设者${index}`,
    state,
  });
  return { userId, playerId };
}

function contribute(who, points, operationId = randomUUID()) {
  return store.contributeToBuild({
    userId: who.userId,
    operationId,
    points,
    requestHash: JSON.stringify({ type: "build.contribute", points }),
    now,
  });
}

const a = makePlayer(1);
const b = makePlayer(2);

const initial = store.getBuildState(null, now);
assert(initial.project.id === BUILD_PROJECT.id, "active project exists");
assert(initial.phases.length === 3, "three phases");
assert(initial.totalProgress === 0, "starts at zero");
assert(initial.me === null, "guest has no personal state");

const first = contribute(a, 5, "build-op-a-1");
assert(first.replay === false, "first contribution executes");
assert(first.result.acceptedPoints === 5, "accepts five points");
assert(first.result.goldSpent === 50_000, "charges five point cost");
assert(first.state.gold === 950_000, "deducts player gold");
assert(first.revision === 2, "bumps player revision");

const replay = contribute(a, 5, "build-op-a-1");
assert(replay.replay === true, "same operation replays");
assert(replay.result.acceptedPoints === 5, "replay returns original result");

expectCode(
  () =>
    store.contributeToBuild({
      userId: a.userId,
      operationId: "build-op-a-1",
      points: 1,
      requestHash: "different-hash",
      now,
    }),
  "OPERATION_CONFLICT",
  "same operation with different hash conflicts",
);

const afterA = store.getBuildState(a.userId, now);
assert(afterA.me.points === 5, "personal total");
assert(afterA.participants === 1, "one participant");
assert(afterA.recent[0].name === "建设者1", "recent participant name");

const second = contribute(b, 5, "build-op-b-1");
assert(second.result.acceptedPoints === 5, "second player contributes");
assert(store.getBuildState(null, now).totalProgress === 10, "progress sums players");

// 阶段上限：地基 30 点。A 再捐 5+5+5=15 点到 20 后达到个人上限。
for (let i = 0; i < 3; i += 1) {
  contribute(a, 5, `build-op-a-${i + 2}`);
}
assert(store.getBuildState(a.userId, now).me.points === 20, "personal cap reached");
expectCode(
  () => contribute(a, 1, "build-op-a-over"),
  "PLAYER_LIMIT",
  "personal cap rejects extra",
);

// B 继续把地基补到 30，进入桥面。
contribute(b, 5, "build-op-b-2");
contribute(b, 5, "build-op-b-3");
const phaseOne = store.getBuildState(null, now);
assert(phaseOne.phases[0].progress === 30, "foundation reaches target");
assert(phaseOne.phases[0].complete === true, "foundation complete");
assert(phaseOne.phases[1].current === true, "deck becomes current");
assert(phaseOne.phases[1].progress === 5, "overflow goes to next phase");

// 金币不足：新玩家只有 5000。
const c = makePlayer(3);
store.db
  .prepare("UPDATE players SET save_json=? WHERE user_id=?")
  .run(
    JSON.stringify({ ...createNewSave(now), gold: 5_000 }),
    c.userId,
  );
expectCode(
  () => contribute(c, 1, "build-op-c-1"),
  "GOLD_NOT_ENOUGH",
  "insufficient gold rejects",
);

// 纪念领取：A 有 20 点，先领 first，再重复领取应失败。
const claimA = store.claimBuildReward({
  userId: a.userId,
  operationId: "build-claim-a-1",
  tierId: "first",
  requestHash: "claim-a-1",
  now,
});
assert(claimA.result.tierId === "first", "claim first reward");
const afterClaim = store.getBuildState(a.userId, now);
assert(
  afterClaim.me.rewards.find((entry) => entry.id === "first").claimed === true,
  "reward marked claimed",
);
expectCode(
  () =>
    store.claimBuildReward({
      userId: a.userId,
      operationId: "build-claim-a-2",
      tierId: "first",
      requestHash: "claim-a-2",
      now,
    }),
  "REWARD_CLAIMED",
  "duplicate reward rejected",
);
expectCode(
  () =>
    store.claimBuildReward({
      userId: b.userId,
      operationId: "build-claim-b-complete",
      tierId: "complete",
      requestHash: "claim-b-complete",
      now,
    }),
  "REWARD_NOT_ELIGIBLE",
  "complete reward requires finished project",
);

// 项目到期：惰性结算；之后拒绝捐献。
now = initial.project.endsAt + 1;
const settled = store.getBuildState(null, now);
assert(settled.project.status === "SETTLED", "project settles after endsAt");
expectCode(
  () => contribute(b, 1, "build-op-b-late"),
  "PROJECT_CLOSED",
  "expired project rejects contributions",
);

store.close();
rmSync(dir, { recursive: true, force: true });
console.log("build-store tests passed");
