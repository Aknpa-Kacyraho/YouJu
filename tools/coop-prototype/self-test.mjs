/**
 * 《共谋》2p 原型规则自测。
 * 运行：node tools/coop-prototype/self-test.mjs
 * 零依赖；只导入规则模块，不启动服务器。
 */

import assert from "node:assert/strict";
import {
  applyAction,
  createGame,
  currentPrivateSeat,
  listSolutionCandidates,
  ORIENTATION_ARROWS,
  viewFor,
} from "./rules.mjs";

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`not ok - ${name}`);
    console.error(error.stack ?? String(error));
  }
}

function actionState(seed) {
  const state = createGame(seed);
  state.phase = "action";
  state.commSeat = null;
  state.turnSeat = 0;
  state.turnIndex = 0;
  return state;
}

function blocked(state, cell) {
  return (
    state.board.obstacles.some(
      (obstacle) => obstacle.row === cell.row && obstacle.col === cell.col,
    ) ||
    state.board.leaks.some(
      (leak) => leak.row === cell.row && leak.col === cell.col,
    )
  );
}

function freeCellIndex(state, zone, preferred) {
  if (
    preferred !== undefined &&
    preferred !== null &&
    !blocked(state, zone.cells[preferred])
  ) {
    return preferred;
  }
  return zone.cells.findIndex((cell) => !blocked(state, cell));
}

function matchesClue(candidate, clue) {
  if (clue.kind === "module-in-zone") {
    return candidate.zoneModule[clue.args.zone] === clue.args.module;
  }
  if (clue.kind === "zone-cell-exact") {
    return candidate.zoneCell[clue.args.zone] === clue.args.cell;
  }
  return true;
}

function candidatesFor(state, clues) {
  return listSolutionCandidates(state).filter((candidate) =>
    clues.every((clue) => matchesClue(candidate, clue)),
  );
}

function playBot(seed) {
  let state = createGame(seed);
  let guard = 0;
  while (state.phase !== "finished") {
    guard += 1;
    if (guard > 500) throw new Error(`bot 未在 500 步内结束：${seed}`);
    const seat = currentPrivateSeat(state);
    assert.notEqual(seat, null, "bot 找不到当前玩家");
    if (state.phase === "comm") {
      const clue = state.clues.find(
        (item) => item.ownerSeat === seat && !item.shared,
      );
      const result = applyAction(
        state,
        seat,
        clue
          ? { type: "reveal", payload: { clueId: clue.id } }
          : { type: "skipComm" },
      );
      assert.equal(result.ok, true, `bot 通讯失败：${result.error?.message}`);
      state = result.state;
      continue;
    }
    const action = botAction(state, seat);
    let result = applyAction(state, seat, action);
    if (!result.ok) {
      result = applyAction(state, seat, { type: "pass" });
    }
    assert.equal(result.ok, true, `bot 行动失败：${result.error?.message}`);
    state = result.state;
  }
  return state;
}

function botAction(state, seat) {
  if (state.board.leaks.length > 0) {
    const leak = state.board.leaks[0];
    return {
      type: "repair",
      payload: { target: "leak", row: leak.row, col: leak.col },
    };
  }
  if (state.pressure > 0) {
    return { type: "repair", payload: { target: "pressure" } };
  }
  const authority = state.authorities.find((entry) => entry.seat === seat);
  for (const zone of state.board.zones) {
    const desired = state.solution.zoneModule[zone.id];
    const desiredCell = state.solution.zoneCell[zone.id];
    const inCargo = state.cargo.includes(desired);
    const authorized = authority?.modules.includes(desired) ?? false;
    if (zone.module) {
      const installedModule = state.modules.find(
        (item) => item.id === zone.module,
      );
      if (
        installedModule &&
        installedModule.orientation !== zone.requirement
      ) {
        return { type: "rotate", payload: { module: zone.module } };
      }
      if (zone.module === desired) continue;
      const desiredZone = state.board.zones.find(
        (item) => item.module === desired,
      );
      if (desiredZone) {
        return { type: "swap", payload: { a: zone.module, b: desired } };
      }
      if (inCargo && authorized) {
        return { type: "swap", payload: { a: zone.module, b: desired } };
      }
      continue;
    }
    if (zone.mark === null || zone.mark !== desiredCell) {
      const index = freeCellIndex(state, zone, desiredCell);
      if (index >= 0) {
        return { type: "mark", payload: { zone: zone.id, cell: index } };
      }
      continue;
    }
    if (inCargo && !authorized) continue;
    return { type: "place", payload: { module: desired, zone: zone.id } };
  }
  return { type: "pass" };
}

/* ------------------------------------------------------------------ */
/* 生成                                                                */
/* ------------------------------------------------------------------ */

const SEEDS = ["playtest-01", "smoke", "alpha", "x", "β-测试", "seed-123"];

test("同 seed 生成完全相同；不同 seed 不同", () => {
  const first = createGame("same-seed");
  const second = createGame("same-seed");
  assert.deepEqual(first, second);
  assert.notDeepEqual(first, createGame("other-seed"));
});

test("空 seed 归一化为 playtest-01；3 人模式明确拒绝", () => {
  assert.equal(createGame("   ").seed, "playtest-01");
  assert.equal(createGame(null).seed, "playtest-01");
  assert.throws(() => createGame("x", 3), /只实现 2 人模式/);
});

test("棋盘：3 个不重叠 2×2 区、障碍数量、真实接口在自由格", () => {
  for (const seed of SEEDS) {
    const state = createGame(seed);
    assert.equal(state.board.size, 6);
    assert.equal(state.board.zones.length, 3);
    const seen = new Set();
    for (const zone of state.board.zones) {
      assert.equal(zone.cells.length, 4);
      for (const cell of zone.cells) {
        assert.ok(cell.row >= 0 && cell.row < 6);
        assert.ok(cell.col >= 0 && cell.col < 6);
        const key = `${cell.row}:${cell.col}`;
        assert.equal(seen.has(key), false, `${seed} 区重叠于 ${key}`);
        seen.add(key);
      }
      const free = zone.cells.filter((cell) => !blocked(state, cell));
      assert.ok(free.length >= 3, `${seed} 区自由格不足 3`);
      const solutionCell = zone.cells[state.solution.zoneCell[zone.id]];
      assert.equal(
        blocked(state, solutionCell),
        false,
        `${seed} 真实接口落在障碍上`,
      );
    }
    assert.ok(state.board.obstacles.length >= 3);
    assert.ok(state.board.obstacles.length <= 7);
    assert.equal(new Set(state.solution.zoneModule).size, 3);
    assert.deepEqual(
      [...state.modules.map((item) => item.id)].sort(),
      ["ESC", "O2", "PWR"],
    );
    assert.deepEqual([...state.cargo].sort(), ["ESC", "O2", "PWR"]);
    assert.equal(state.pressure, 0);
    assert.equal(state.round, 1);
    assert.equal(state.phase, "comm");
    assert.equal(state.commSeat, 0);
  }
});

test("线索：每人 3 条；单人不足；并集唯一且等于真实解", () => {
  for (const seed of SEEDS) {
    const state = createGame(seed);
    assert.equal(state.clues.length, 6);
    assert.equal(state.clues.filter((clue) => clue.ownerSeat === 0).length, 3);
    assert.equal(state.clues.filter((clue) => clue.ownerSeat === 1).length, 3);
    const all = candidatesFor(state, []);
    const solo0 = candidatesFor(
      state,
      state.clues.filter((clue) => clue.ownerSeat === 0),
    );
    const solo1 = candidatesFor(
      state,
      state.clues.filter((clue) => clue.ownerSeat === 1),
    );
    const union = candidatesFor(state, state.clues);
    assert.ok(solo0.length > 1, `${seed} 玩家 1 可独解`);
    assert.ok(solo1.length > 1, `${seed} 玩家 2 可独解`);
    assert.equal(union.length, 1, `${seed} 线索并集不唯一`);
    assert.deepEqual(union[0].zoneModule, state.solution.zoneModule);
    assert.deepEqual(union[0].zoneCell, state.solution.zoneCell);
    assert.ok(all.length >= 162, `${seed} 候选解过少：${all.length}`);
  }
});

/* ------------------------------------------------------------------ */
/* 投影                                                                */
/* ------------------------------------------------------------------ */

test("投影：不暴露 solution / 他人未公开线索 / 结算前 outcome", () => {
  const state = createGame("projection");
  const view0 = viewFor(state, 0);
  const view1 = viewFor(state, 1);
  assert.equal("solution" in view0, false);
  assert.equal("solution" in view1, false);
  assert.equal("seed" in view0, false);
  assert.equal(view0.outcome, null);
  assert.equal(view1.outcome, null);
  assert.equal(view0.publicClues.length, 0);
  assert.ok(view0.privateClues.every((clue) => clue.ownerSeat === 0));
  assert.ok(view1.privateClues.every((clue) => clue.ownerSeat === 1));
  const secret0 = state.clues.find((clue) => clue.ownerSeat === 0).text;
  const secret1 = state.clues.find((clue) => clue.ownerSeat === 1).text;
  assert.equal(JSON.stringify(view1).includes(secret0), false);
  assert.equal(JSON.stringify(view0).includes(secret1), false);
  assert.deepEqual(view0.clueCounts, [3, 3]);
});

test("公开线索：进入公共面板，日志不写线索正文", () => {
  const state = createGame("reveal");
  const clue = state.clues.find((item) => item.ownerSeat === 0);
  assert.ok(clue);
  const result = applyAction(state, 0, {
    type: "reveal",
    payload: { clueId: clue.id },
  });
  assert.equal(result.ok, true);
  assert.equal(result.state.commSeat, 1);
  const view1 = viewFor(result.state, 1);
  assert.equal(view1.publicClues.length, 1);
  assert.equal(view1.publicClues[0].text, clue.text);
  assert.equal(
    viewFor(result.state, 0).privateClues.find((item) => item.id === clue.id)
      .shared,
    true,
  );
  assert.deepEqual(view1.clueCounts, [2, 3]);
  const lastLog = result.state.actionLog.at(-1);
  assert.equal(lastLog.type, "reveal");
  assert.equal(lastLog.text.includes(clue.text), false);
  const otherSecret = result.state.clues.find(
    (item) => item.ownerSeat === 0 && item.id !== clue.id,
  ).text;
  assert.equal(JSON.stringify(view1).includes(otherSecret), false);
});

test("非法行动不修改原状态；错误码稳定", () => {
  const state = createGame("invalid");
  const before = JSON.stringify(state);
  const notYourTurn = applyAction(state, 1, {
    type: "reveal",
    payload: { clueId: state.clues[0].id },
  });
  assert.equal(notYourTurn.ok, false);
  assert.equal(notYourTurn.error.code, "NOT_YOUR_TURN");
  const wrongOwner = applyAction(state, 0, {
    type: "reveal",
    payload: {
      clueId: state.clues.find((item) => item.ownerSeat === 1).id,
    },
  });
  assert.equal(wrongOwner.ok, false);
  assert.equal(wrongOwner.error.code, "CLUE_NOT_YOURS");
  assert.equal(JSON.stringify(state), before);
});

/* ------------------------------------------------------------------ */
/* 行动                                                                */
/* ------------------------------------------------------------------ */

test("通讯顺序：第 2 回合从座位 1 开始，不会跳过另一名玩家", () => {
  let state = createGame("comm-order");
  let first = applyAction(state, 0, { type: "skipComm" });
  assert.equal(first.ok, true);
  assert.equal(first.state.commSeat, 1);
  let second = applyAction(first.state, 1, { type: "skipComm" });
  assert.equal(second.ok, true);
  assert.equal(second.state.phase, "action");
  assert.equal(second.state.turnSeat, 0);
  // 第 1 回合结束
  let mark0 = applyAction(second.state, 0, { type: "pass" });
  let mark1 = applyAction(mark0.state, 1, { type: "pass" });
  assert.equal(mark1.state.round, 2);
  assert.equal(mark1.state.phase, "comm");
  assert.equal(mark1.state.commSeat, 1);
  const seat1Skip = applyAction(mark1.state, 1, { type: "skipComm" });
  assert.equal(seat1Skip.ok, true);
  assert.equal(seat1Skip.state.commSeat, 0);
  const seat0Skip = applyAction(seat1Skip.state, 0, { type: "skipComm" });
  assert.equal(seat0Skip.state.phase, "action");
  assert.equal(seat0Skip.state.turnSeat, 1);
});

test("mark：非法区/格/障碍拒绝；合法标记轮转", () => {
  for (const seed of SEEDS) {
    const state = actionState(seed);
    const badZone = applyAction(state, 0, {
      type: "mark",
      payload: { zone: 9, cell: 0 },
    });
    assert.equal(badZone.ok, false);
    assert.equal(badZone.error.code, "ZONE_NOT_FOUND");
    const badCell = applyAction(state, 0, {
      type: "mark",
      payload: { zone: 0, cell: 9 },
    });
    assert.equal(badCell.ok, false);
    assert.equal(badCell.error.code, "CELL_NOT_IN_ZONE");
    const zoneWithObstacle = state.board.zones.find((zone) =>
      zone.cells.some((cell) => blocked(state, cell)),
    );
    if (zoneWithObstacle) {
      const index = zoneWithObstacle.cells.findIndex((cell) =>
        blocked(state, cell),
      );
      const result = applyAction(state, 0, {
        type: "mark",
        payload: { zone: zoneWithObstacle.id, cell: index },
      });
      assert.equal(result.ok, false);
      assert.equal(result.error.code, "CELL_BLOCKED");
    }
    const zone = state.board.zones[0];
    const index = freeCellIndex(state, zone, state.solution.zoneCell[0]);
    const ok = applyAction(state, 0, {
      type: "mark",
      payload: { zone: zone.id, cell: index },
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.state.turnSeat, 1);
    assert.equal(ok.state.board.zones[0].mark, index);
  }
});

test("授权：从货舱安装需要授权；迁移已安装模块不需要", () => {
  const state = actionState("auth");
  const weak = state.authorities.find((entry) => entry.modules.length === 1);
  const strong = state.authorities.find((entry) => entry.modules.length === 2);
  const strongModule = strong.modules.find(
    (item) => !weak.modules.includes(item),
  );
  assert.ok(strongModule);
  state.turnSeat = weak.seat;
  const zone = state.board.zones[0];
  state.board.zones[0].mark = freeCellIndex(
    state,
    zone,
    state.solution.zoneCell[0],
  );
  const denied = applyAction(state, weak.seat, {
    type: "place",
    payload: { module: strongModule, zone: zone.id },
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, "MODULE_NOT_AUTHORIZED");
  const allowed = applyAction(state, weak.seat, {
    type: "place",
    payload: { module: weak.modules[0], zone: zone.id },
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.state.board.zones[0].module, weak.modules[0]);

  const migrate = actionState("migrate");
  const [source, target] = migrate.board.zones;
  source.mark = freeCellIndex(
    migrate,
    source,
    migrate.solution.zoneCell[source.id],
  );
  target.mark = freeCellIndex(
    migrate,
    target,
    migrate.solution.zoneCell[target.id],
  );
  const moduleId = migrate.modules[0].id;
  source.module = moduleId;
  migrate.cargo = migrate.cargo.filter((id) => id !== moduleId);
  migrate.turnSeat = 0;
  const moved = applyAction(migrate, 0, {
    type: "place",
    payload: { module: moduleId, zone: target.id },
  });
  assert.equal(moved.ok, true);
  assert.equal(moved.state.board.zones[target.id].module, moduleId);
  assert.equal(moved.state.board.zones[source.id].module, null);
});

test("swap：两个货舱模块拒绝；两个已安装模块交换", () => {
  const state = actionState("swap");
  const bothCargo = applyAction(state, 0, {
    type: "swap",
    payload: { a: "O2", b: "PWR" },
  });
  assert.equal(bothCargo.ok, false);
  assert.equal(bothCargo.error.code, "INVALID_PAYLOAD");

  const installed = actionState("swap-installed");
  const [zoneA, zoneB] = installed.board.zones;
  const moduleA = installed.modules[0].id;
  const moduleB = installed.modules[1].id;
  zoneA.mark = freeCellIndex(installed, zoneA, installed.solution.zoneCell[0]);
  zoneB.mark = freeCellIndex(installed, zoneB, installed.solution.zoneCell[1]);
  zoneA.module = moduleA;
  zoneB.module = moduleB;
  installed.cargo = installed.cargo.filter(
    (id) => id !== moduleA && id !== moduleB,
  );
  installed.turnSeat = 0;
  const swapped = applyAction(installed, 0, {
    type: "swap",
    payload: { a: moduleA, b: moduleB },
  });
  assert.equal(swapped.ok, true);
  assert.equal(swapped.state.board.zones[zoneA.id].module, moduleB);
  assert.equal(swapped.state.board.zones[zoneB.id].module, moduleA);
});

test("repair：压力 -1、移除泄漏；无目标时拒绝", () => {
  const state = actionState("repair");
  state.pressure = 1;
  state.turnSeat = 0;
  const pressure = applyAction(state, 0, {
    type: "repair",
    payload: { target: "pressure" },
  });
  assert.equal(pressure.ok, true);
  assert.equal(pressure.state.pressure, 0);

  const leakState = actionState("repair-leak");
  leakState.board.leaks = [{ row: 0, col: 0 }];
  leakState.turnSeat = 0;
  const leak = applyAction(leakState, 0, {
    type: "repair",
    payload: { target: "leak", row: 0, col: 0 },
  });
  assert.equal(leak.ok, true);
  assert.equal(leak.state.board.leaks.length, 0);

  const noPressure = applyAction(actionState("no-pressure"), 0, {
    type: "repair",
    payload: { target: "pressure" },
  });
  assert.equal(noPressure.ok, false);
  assert.equal(noPressure.error.code, "NO_PRESSURE");
  const noLeak = applyAction(actionState("no-leak"), 0, {
    type: "repair",
    payload: { target: "leak", row: 1, col: 1 },
  });
  assert.equal(noLeak.ok, false);
  assert.equal(noLeak.error.code, "NO_LEAK");
});

/* ------------------------------------------------------------------ */
/* 故障与结算                                                          */
/* ------------------------------------------------------------------ */

test("第 2 回合末故障：压力 +1、泄漏、已安装模块旋转 +1", () => {
  const state = actionState("fault-rotate");
  state.round = 2;
  state.roundStartSeat = 1;
  state.turnSeat = 1;
  state.turnIndex = 0;
  const zone = state.board.zones[0];
  zone.mark = freeCellIndex(state, zone, state.solution.zoneCell[0]);
  const moduleId = state.solution.zoneModule[0];
  const installedModule = state.modules.find((item) => item.id === moduleId);
  const before = installedModule.orientation;
  zone.module = moduleId;
  state.cargo = state.cargo.filter((id) => id !== moduleId);
  const first = applyAction(state, 1, { type: "pass" });
  assert.equal(first.ok, true);
  const second = applyAction(first.state, 0, { type: "pass" });
  assert.equal(second.ok, true);
  assert.equal(second.state.pressure, 1);
  assert.equal(second.state.faults, 1);
  assert.equal(second.state.round, 3);
  const rotated = second.state.modules.find((item) => item.id === moduleId);
  assert.equal(rotated.orientation, (before + 1) % 4);
  assert.ok(second.state.board.leaks.length >= 1);
  assert.ok(
    second.state.actionLog.some((entry) => entry.type === "fault.rotate"),
  );
  assert.ok(
    second.state.actionLog.some((entry) => entry.type === "fault.pressure"),
  );
  assert.equal(ORIENTATION_ARROWS.length, 4);
});

test("压力达到 3 立即失败（优先于目标完成）", () => {
  const state = actionState("pressure-loss");
  state.round = 6;
  state.roundStartSeat = 0;
  state.turnSeat = 0;
  state.turnIndex = 0;
  state.pressure = 2;
  state.board.zones.forEach((zone) => {
    zone.mark = state.solution.zoneCell[zone.id];
    zone.module = state.solution.zoneModule[zone.id];
    const installedModule = state.modules.find(
      (item) => item.id === zone.module,
    );
    installedModule.orientation = zone.requirement;
  });
  state.cargo = [];
  const first = applyAction(state, 0, { type: "pass" });
  const second = applyAction(first.state, 1, { type: "pass" });
  assert.equal(second.state.phase, "finished");
  assert.equal(second.state.outcome.win, false);
  // 故障会旋转一个已安装模块，因此完成度通常从 3 降到 2；
  // 这里只断言压力失败优先于任何目标完成。
  assert.ok(second.state.outcome.completion >= 2);
  assert.ok(second.state.outcome.reason.includes("压力"));
  assert.deepEqual(second.state.outcome.winnerSeats, []);
});

test("第 8 回合结束：全对获胜；未完成失败", () => {
  const winState = actionState("win");
  winState.round = 8;
  winState.turnSeat = 0;
  winState.turnIndex = 0;
  winState.board.zones.forEach((zone) => {
    zone.mark = winState.solution.zoneCell[zone.id];
    zone.module = winState.solution.zoneModule[zone.id];
    const installedModule = winState.modules.find(
      (item) => item.id === zone.module,
    );
    installedModule.orientation = zone.requirement;
  });
  winState.cargo = [];
  const winFirst = applyAction(winState, 0, { type: "pass" });
  const win = applyAction(winFirst.state, 1, { type: "pass" });
  assert.equal(win.state.phase, "finished");
  assert.equal(win.state.outcome.win, true);
  assert.equal(win.state.outcome.completion, 3);
  assert.deepEqual(win.state.outcome.winnerSeats, [0, 1]);

  const lossState = actionState("loss");
  lossState.round = 8;
  lossState.turnSeat = 0;
  lossState.turnIndex = 0;
  const lossFirst = applyAction(lossState, 0, { type: "pass" });
  const loss = applyAction(lossFirst.state, 1, { type: "pass" });
  assert.equal(loss.state.phase, "finished");
  assert.equal(loss.state.outcome.win, false);
  assert.ok(loss.state.outcome.reason.includes("回合耗尽"));
});

test("结算后投影才包含真实解与全部线索", () => {
  const state = playBot("bot-1");
  assert.equal(state.phase, "finished");
  assert.ok(state.outcome);
  const view = viewFor(state, 0);
  assert.ok(view.outcome);
  assert.ok(view.outcome.solution);
  assert.deepEqual(view.outcome.solution.zoneModule, state.solution.zoneModule);
  assert.equal(view.outcome.clues.length, 6);
  assert.equal("solution" in view, false);
});

test("固定 seed 完整局可结束、状态可 JSON 序列化", () => {
  for (const seed of ["bot-1", "bot-2", "bot-3", "bot-4"]) {
    const state = playBot(seed);
    assert.equal(state.phase, "finished");
    assert.equal(state.outcome.targetResults.length, 3);
    assert.equal(state.outcome.stats.actionsBySeat.length, 2);
    assert.equal(state.outcome.clues.length, 6);
    assert.equal(typeof state.outcome.win, "boolean");
    const serialized = JSON.stringify(state);
    assert.deepEqual(JSON.parse(serialized), state);
    assert.ok(state.actionLog.length > 0);
  }
});

/* ------------------------------------------------------------------ */

if (failures.length > 0) {
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exitCode = 1;
} else {
  console.log(`\n${passed} passed, 0 failed`);
}
