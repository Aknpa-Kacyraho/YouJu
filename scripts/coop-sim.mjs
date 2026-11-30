#!/usr/bin/env node
/**
 * 《共谋》/ coop-station 规则模拟（启发式，不是正式实现）
 *
 * 目的：验证 2–4 人、6×6 共享棋盘、非对称私有蓝图碎片、故障压力这套 MVP
 * 是否真的产生合作与推理。2p/3p 用 3 模块/3 目标；4p 默认用四模块/四目标
 * （--variant=4mod），也支持角色化对照（--variant=roles）和旧 3mod 对照。
 *
 * 约束：
 * - 零依赖，Node 26。
 * - 可重复：所有随机来自 seed 派生的 PRNG；不使用 Math.random / Date.now。
 * - 输出 JSON + Markdown 表格；不读写数据库，不启动服务。
 *
 * 这不是 GameDefinition，不注册游戏，不进入正式实现。
 *
 * 用法：
 *   node scripts/coop-sim.mjs
 *   node scripts/coop-sim.mjs --seeds=1000 --json
 *   node scripts/coop-sim.mjs --modes=2,4 --seeds=500
 *   node scripts/coop-sim.mjs --sweep
 *   node scripts/coop-sim.mjs --self-test
 */

const GAME_NAME = "共谋 / coop-station";
const ZONE_NAMES = ["α", "β", "γ", "δ"];
const MODULE_NAMES = ["O2", "PWR", "ESC", "COM"];
const CELL_NAMES = ["左上", "右上", "左下", "右下"];

// ---------------------------------------------------------------------------
// 确定性 PRNG
// ---------------------------------------------------------------------------

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mix32(input) {
  let value = input >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  value ^= value >>> 16;
  return value >>> 0;
}

/** mulberry32：返回 [0,1) 的确定性浮点数。 */
function makeRng(seed) {
  let state = mix32(fnv1a(seed));
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function shuffle(rng, items) {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = randInt(rng, 0, index);
    const temp = result[index];
    result[index] = result[swap];
    result[swap] = temp;
  }
  return result;
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function range(count) {
  return Array.from({ length: count }, (_, index) => index);
}

/** 生成 0..count-1 的全排列；2p/3p 用 3，4p 四模块用 4。 */
function permutationsOf(count) {
  const result = [];
  const current = [];
  const used = Array.from({ length: count }, () => false);
  function walk() {
    if (current.length === count) {
      result.push(current.slice());
      return;
    }
    for (let value = 0; value < count; value += 1) {
      if (used[value]) continue;
      used[value] = true;
      current.push(value);
      walk();
      current.pop();
      used[value] = false;
    }
  }
  walk();
  return result;
}

// ---------------------------------------------------------------------------
// 位集：候选解最多 6 × 4^3 = 384 个，12 个 Uint32 足够
// ---------------------------------------------------------------------------

function wordsFor(count) {
  return Math.max(1, Math.ceil(count / 32));
}

function allMask(count) {
  const words = new Uint32Array(wordsFor(count));
  for (let index = 0; index < count; index += 1) {
    words[index >>> 5] |= 1 << (index & 31);
  }
  return words;
}

function maskFromIndices(indices, count) {
  const words = new Uint32Array(wordsFor(count));
  for (const index of indices) {
    words[index >>> 5] |= 1 << (index & 31);
  }
  return words;
}

function popcount32(value) {
  let x = value >>> 0;
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  x = (x + (x >>> 4)) & 0x0f0f0f0f;
  return (Math.imul(x, 0x01010101) >>> 24) & 0xff;
}

function popcountMask(mask) {
  let total = 0;
  for (const word of mask) total += popcount32(word);
  return total;
}

function andMasks(a, b) {
  const result = new Uint32Array(a.length);
  for (let index = 0; index < a.length; index += 1) {
    result[index] = a[index] & b[index];
  }
  return result;
}

function andCount(a, b) {
  let total = 0;
  for (let index = 0; index < a.length; index += 1) {
    total += popcount32(a[index] & b[index]);
  }
  return total;
}

function intersectMasks(masks, count) {
  let current = allMask(count);
  for (const mask of masks) current = andMasks(current, mask);
  return current;
}

function maskHas(mask, index) {
  return (mask[index >>> 5] & (1 << (index & 31))) !== 0;
}

// ---------------------------------------------------------------------------
// 棋盘与候选解
// ---------------------------------------------------------------------------

function cellKey(cell) {
  return `${cell.r},${cell.c}`;
}

function zoneCells(position) {
  return [
    { r: position.r, c: position.c },
    { r: position.r, c: position.c + 1 },
    { r: position.r + 1, c: position.c },
    { r: position.r + 1, c: position.c + 1 },
  ];
}

function cellRow(cell) {
  return cell.r;
}

function cellCol(cell) {
  return cell.c;
}

function manhattan(a, b) {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
}

function enumerateCandidates(
  zones,
  permanent,
  trueSolution,
  moduleCount,
  zoneCount,
) {
  const freeCells = zones.map((zone) =>
    zone.cells
      .map((cell, index) => ({ cell, index }))
      .filter(({ cell }) => !permanent.has(cellKey(cell)))
      .map(({ index }) => index),
  );
  const candidates = [];
  const zc = [];
  function walk(zoneIndex, zm) {
    if (zoneIndex === zoneCount) {
      candidates.push({ zm: zm.slice(), zc: zc.slice() });
      return;
    }
    for (const cell of freeCells[zoneIndex]) {
      zc.push(cell);
      walk(zoneIndex + 1, zm);
      zc.pop();
    }
  }
  for (const zm of permutationsOf(moduleCount)) {
    walk(0, zm);
  }
  const trueIndex = candidates.findIndex(
    (candidate) =>
      arraysEqual(candidate.zm, trueSolution.zm) &&
      arraysEqual(candidate.zc, trueSolution.zc),
  );
  return { candidates, freeCells, trueIndex };
}

function zoneContainingModule(candidate, moduleIndex) {
  for (let zone = 0; zone < candidate.zm.length; zone += 1) {
    if (candidate.zm[zone] === moduleIndex) return zone;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// 线索
// ---------------------------------------------------------------------------

function clueGroup(kind) {
  if (kind === "module-in-zone" || kind === "module-not-in-zone") {
    return "placement";
  }
  if (kind.startsWith("zone-cell-")) return "cell";
  if (kind.startsWith("module-global-") || kind === "module-not-global-row") {
    return "alignment";
  }
  if (
    kind === "module-distance" ||
    kind === "modules-same-row" ||
    kind === "modules-different-col"
  ) {
    return "relation";
  }
  return "other";
}

function clueTopics(kind, args) {
  switch (kind) {
    case "module-in-zone":
    case "module-not-in-zone":
      return [`m${args.module}`, `z${args.zone}`];
    case "zone-cell-row":
    case "zone-cell-col":
    case "zone-cell-exact":
      return [`z${args.zone}`];
    case "module-global-row":
    case "module-global-col":
    case "module-not-global-row":
      return [`m${args.module}`];
    case "module-distance":
    case "modules-same-row":
    case "modules-different-col":
      return [`m${args.m1}`, `m${args.m2}`];
    default:
      return [];
  }
}

function describeClue(kind, args) {
  const m = MODULE_NAMES[args.module];
  const z = ZONE_NAMES[args.zone];
  const m1 = MODULE_NAMES[args.m1];
  const m2 = MODULE_NAMES[args.m2];
  switch (kind) {
    case "module-in-zone":
      return `${m} 的接口在 ${z} 区。`;
    case "module-not-in-zone":
      return `${m} 的接口不在 ${z} 区。`;
    case "zone-cell-row":
      return `${z} 区的接口在${args.row === 0 ? "上排" : "下排"}。`;
    case "zone-cell-col":
      return `${z} 区的接口在${args.col === 0 ? "左列" : "右列"}。`;
    case "zone-cell-exact":
      return `${z} 区的接口在${CELL_NAMES[args.cell]}。`;
    case "module-global-row":
      return `${m} 的接口在第 ${args.row + 1} 行。`;
    case "module-global-col":
      return `${m} 的接口在第 ${args.col + 1} 列。`;
    case "module-not-global-row":
      return `${m} 的接口不在第 ${args.row + 1} 行。`;
    case "module-distance":
      return `${m1} 与 ${m2} 的接口横向+纵向距离 ${args.op} ${args.threshold} 格。`;
    case "modules-same-row":
      return `${m1} 与 ${m2} 的接口在同一行。`;
    case "modules-different-col":
      return `${m1} 与 ${m2} 的接口不在同一列。`;
    default:
      return `${kind} ${JSON.stringify(args)}`;
  }
}

function buildCluePool({ zones, candidates, trueIndex }) {
  const pool = [];
  const seen = new Set();
  const count = candidates.length;
  const zoneCount = zones.length;
  const moduleCount = candidates[0]?.zm.length ?? 0;

  function add(kind, args, test, cost) {
    const key = `${kind}:${JSON.stringify(args)}`;
    if (seen.has(key)) return;
    const indices = [];
    for (let index = 0; index < count; index += 1) {
      if (test(candidates[index])) indices.push(index);
    }
    if (indices.length === 0 || indices.length === count) return;
    if (!indices.includes(trueIndex)) return;
    seen.add(key);
    pool.push({
      kind,
      args,
      text: describeClue(kind, args),
      mask: maskFromIndices(indices, count),
      cost,
      topics: clueTopics(kind, args),
      group: clueGroup(kind),
    });
  }

  for (let moduleIndex = 0; moduleIndex < moduleCount; moduleIndex += 1) {
    for (let zone = 0; zone < zoneCount; zone += 1) {
      add(
        "module-in-zone",
        { module: moduleIndex, zone },
        (candidate) => candidate.zm[zone] === moduleIndex,
        1.0,
      );
      add(
        "module-not-in-zone",
        { module: moduleIndex, zone },
        (candidate) => candidate.zm[zone] !== moduleIndex,
        0.8,
      );
    }
  }

  for (let zone = 0; zone < zoneCount; zone += 1) {
    for (let row = 0; row < 2; row += 1) {
      add(
        "zone-cell-row",
        { zone, row },
        (candidate) =>
          cellRow(zones[zone].cells[candidate.zc[zone]]) === row,
        0.7,
      );
    }
    for (let col = 0; col < 2; col += 1) {
      add(
        "zone-cell-col",
        { zone, col },
        (candidate) =>
          cellCol(zones[zone].cells[candidate.zc[zone]]) === col,
        0.7,
      );
    }
    for (let cell = 0; cell < 4; cell += 1) {
      const globalCell = zones[zone].cells[cell];
      if (!globalCell) continue;
      if (candidates.some((candidate) => candidate.zc[zone] === cell)) {
        add(
          "zone-cell-exact",
          { zone, cell },
          (candidate) => candidate.zc[zone] === cell,
          1.35,
        );
      }
    }
  }

  for (let moduleIndex = 0; moduleIndex < moduleCount; moduleIndex += 1) {
    for (let row = 0; row < 6; row += 1) {
      add(
        "module-global-row",
        { module: moduleIndex, row },
        (candidate) => {
          const zone = zoneContainingModule(candidate, moduleIndex);
          if (zone < 0) return false;
          return cellRow(zones[zone].cells[candidate.zc[zone]]) === row;
        },
        1.0,
      );
      add(
        "module-not-global-row",
        { module: moduleIndex, row },
        (candidate) => {
          const zone = zoneContainingModule(candidate, moduleIndex);
          if (zone < 0) return false;
          return cellRow(zones[zone].cells[candidate.zc[zone]]) !== row;
        },
        0.7,
      );
    }
    for (let col = 0; col < 6; col += 1) {
      add(
        "module-global-col",
        { module: moduleIndex, col },
        (candidate) => {
          const zone = zoneContainingModule(candidate, moduleIndex);
          if (zone < 0) return false;
          return cellCol(zones[zone].cells[candidate.zc[zone]]) === col;
        },
        1.0,
      );
    }
  }

  for (let m1 = 0; m1 < moduleCount; m1 += 1) {
    for (let m2 = m1 + 1; m2 < moduleCount; m2 += 1) {
      add(
        "module-distance",
        { m1, m2, op: ">=", threshold: 3 },
        (candidate) => {
          const z1 = zoneContainingModule(candidate, m1);
          const z2 = zoneContainingModule(candidate, m2);
          return (
            manhattan(
              zones[z1].cells[candidate.zc[z1]],
              zones[z2].cells[candidate.zc[z2]],
            ) >= 3
          );
        },
        0.9,
      );
      add(
        "module-distance",
        { m1, m2, op: "<=", threshold: 2 },
        (candidate) => {
          const z1 = zoneContainingModule(candidate, m1);
          const z2 = zoneContainingModule(candidate, m2);
          return (
            manhattan(
              zones[z1].cells[candidate.zc[z1]],
              zones[z2].cells[candidate.zc[z2]],
            ) <= 2
          );
        },
        0.9,
      );
      add(
        "modules-same-row",
        { m1, m2 },
        (candidate) => {
          const z1 = zoneContainingModule(candidate, m1);
          const z2 = zoneContainingModule(candidate, m2);
          return (
            cellRow(zones[z1].cells[candidate.zc[z1]]) ===
            cellRow(zones[z2].cells[candidate.zc[z2]])
          );
        },
        0.8,
      );
      add(
        "modules-different-col",
        { m1, m2 },
        (candidate) => {
          const z1 = zoneContainingModule(candidate, m1);
          const z2 = zoneContainingModule(candidate, m2);
          return (
            cellCol(zones[z1].cells[candidate.zc[z1]]) !==
            cellCol(zones[z2].cells[candidate.zc[z2]])
          );
        },
        0.8,
      );
    }
  }

  return pool;
}

function selectClues(pool, candidateCount, targetSize, rng) {
  let current = allMask(candidateCount);
  const selected = [];
  const used = new Set();

  while (popcountMask(current) > 1) {
    let best = null;
    const currentCount = popcountMask(current);
    for (let index = 0; index < pool.length; index += 1) {
      if (used.has(index)) continue;
      const inter = andCount(current, pool[index].mask);
      if (inter === 0 || inter === currentCount) continue;
      // 尽量凑够 targetSize 条线索，不要过早收敛到唯一解。
      if (selected.length < targetSize - 1 && inter === 1) continue;
      const score = inter * (pool[index].cost + 0.25 * rng());
      if (!best || score < best.score) best = { index, score };
    }

    if (!best) {
      // 没有“非收敛”线索时，允许用会收敛的线索。
      for (let index = 0; index < pool.length; index += 1) {
        if (used.has(index)) continue;
        const inter = andCount(current, pool[index].mask);
        if (inter === 0 || inter === currentCount) continue;
        const score = inter * (pool[index].cost + 0.25 * rng());
        if (!best || score < best.score) best = { index, score };
      }
    }
    if (!best) return null;

    used.add(best.index);
    selected.push(best.index);
    current = andMasks(current, pool[best.index].mask);
    if (selected.length > targetSize * 2 + 6) return null;
  }

  return { selected, mask: current };
}

function pruneClues(selected, pool, candidateCount, rng) {
  let current = selected.slice();
  const order = shuffle(rng, current);
  for (const clueIndex of order) {
    const rest = current.filter((index) => index !== clueIndex);
    if (rest.length === 0) continue;
    const mask = intersectMasks(
      rest.map((index) => pool[index].mask),
      candidateCount,
    );
    if (popcountMask(mask) === 1) current = rest;
  }
  return current;
}

function playerCanTakeClue(state, clue) {
  const modules = new Set(state.modules);
  const zones = new Set(state.zones);
  for (const topic of clue.topics) {
    if (topic.startsWith("m")) modules.add(topic);
    else if (topic.startsWith("z")) zones.add(topic);
  }
  return modules.size <= 2 && zones.size <= 2;
}

function addTopics(state, clue) {
  for (const topic of clue.topics) {
    if (topic.startsWith("m")) state.modules.add(topic);
    else if (topic.startsWith("z")) state.zones.add(topic);
  }
}

function clueHasModule(clue, moduleIndex) {
  return clue.topics.includes(`m${moduleIndex}`);
}

function distributeClues({
  critical,
  pool,
  candidateCount,
  playerCount,
  cluesPerPlayer,
  seatModules = null,
  roleGroups = null,
  roleGroupsRequired = false,
  rng,
}) {
  const players = Array.from({ length: playerCount }, () => []);
  const topics = Array.from({ length: playerCount }, () => ({
    modules: new Set(),
    zones: new Set(),
  }));
  let capRelaxed = false;

  const shuffledCritical = shuffle(rng, critical);
  for (const clueIndex of shuffledCritical) {
    const clue = pool[clueIndex];
    let bestPlayer = -1;
    let bestScore = Infinity;
    for (let player = 0; player < playerCount; player += 1) {
      if (!playerCanTakeClue(topics[player], clue)) continue;
      const ownModule =
        seatModules && clueHasModule(clue, seatModules[player]);
      const roleMatch = roleGroups && roleGroups[player].includes(clue.group);
      const overlap =
        clue.topics.filter((topic) => {
          if (topic.startsWith("m")) return topics[player].modules.has(topic);
          return topics[player].zones.has(topic);
        }).length +
        players[player].length * 0.5 +
        (ownModule ? -20 : 0) +
        (roleMatch ? -8 : 0);
      if (overlap < bestScore) {
        bestScore = overlap;
        bestPlayer = player;
      }
    }
    if (bestPlayer < 0) {
      // 放宽“每人最多 2 模块/2 区域”的限制，优先给线索最少的人。
      capRelaxed = true;
      for (let player = 0; player < playerCount; player += 1) {
        const score = players[player].length + rng() * 0.01;
        if (score < bestScore) {
          bestScore = score;
          bestPlayer = player;
        }
      }
    }
    if (bestPlayer < 0) return null;
    players[bestPlayer].push(clueIndex);
    addTopics(topics[bestPlayer], clue);
  }

  const used = new Set(players.flat());
  for (let player = 0; player < playerCount; player += 1) {
    while (players[player].length < cluesPerPlayer) {
      const currentMask = intersectMasks(
        players[player].map((index) => pool[index].mask),
        candidateCount,
      );
      let best = null;
      for (let index = 0; index < pool.length; index += 1) {
        if (used.has(index)) continue;
        const clue = pool[index];
        if (!playerCanTakeClue(topics[player], clue)) continue;
        const nextMask = andMasks(currentMask, clue.mask);
        if (popcountMask(nextMask) <= 1) continue;
        const nextCount = popcountMask(nextMask);
        const currentCount = popcountMask(currentMask);
        const reduction = currentCount - nextCount;
        // 优先弱线索 + 新主题，避免把一个人的信息补成唯一解。
        const topicBonus = clue.topics.some((topic) =>
          topic.startsWith("m")
            ? !topics[player].modules.has(topic)
            : !topics[player].zones.has(topic),
        )
          ? 4
          : 0;
        const hasOwnModule =
          seatModules &&
          players[player].some((held) =>
            clueHasModule(pool[held], seatModules[player]),
          );
        const ownModuleBonus =
          seatModules && !hasOwnModule && clueHasModule(clue, seatModules[player])
            ? -12
            : 0;
        const hasRoleGroup =
          roleGroups &&
          players[player].some((held) =>
            roleGroups[player].includes(pool[held].group),
          );
        const roleBonus =
          roleGroups && !hasRoleGroup && roleGroups[player].includes(clue.group)
            ? -6
            : 0;
        const score =
          nextCount -
          topicBonus * 8 +
          reduction * 0.2 +
          ownModuleBonus +
          roleBonus;
        if (!best || score < best.score) best = { index, score };
      }
      if (!best) break;
      players[player].push(best.index);
      used.add(best.index);
      addTopics(topics[player], pool[best.index]);
    }
  }

  // 如果某人的线索把自己变成唯一解，尝试和另一名玩家交换线索。
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let soloPlayer = -1;
    for (let player = 0; player < playerCount; player += 1) {
      const mask = intersectMasks(
        players[player].map((index) => pool[index].mask),
        candidateCount,
      );
      if (popcountMask(mask) <= 1) {
        soloPlayer = player;
        break;
      }
    }
    if (soloPlayer < 0) break;

    let fixed = false;
    for (let other = 0; other < playerCount && !fixed; other += 1) {
      if (other === soloPlayer) continue;
      for (let a = 0; a < players[soloPlayer].length && !fixed; a += 1) {
        for (let b = 0; b < players[other].length && !fixed; b += 1) {
          const swapped = players.map((list) => list.slice());
          const temp = swapped[soloPlayer][a];
          swapped[soloPlayer][a] = swapped[other][b];
          swapped[other][b] = temp;
          const soloMask = intersectMasks(
            swapped[soloPlayer].map((index) => pool[index].mask),
            candidateCount,
          );
          const otherMask = intersectMasks(
            swapped[other].map((index) => pool[index].mask),
            candidateCount,
          );
          if (popcountMask(soloMask) > 1 && popcountMask(otherMask) > 1) {
            players[soloPlayer] = swapped[soloPlayer];
            players[other] = swapped[other];
            fixed = true;
          }
        }
      }
    }
    if (!fixed) return null;
  }

  // 最终检查：每个人都不能唯一解。
  for (let player = 0; player < playerCount; player += 1) {
    const mask = intersectMasks(
      players[player].map((index) => pool[index].mask),
      candidateCount,
    );
    if (popcountMask(mask) <= 1) return null;
  }

  // 4p 变体：每名玩家至少有一条与自己模块相关的线索。
  if (seatModules) {
    for (let player = 0; player < playerCount; player += 1) {
      const hasOwn = players[player].some((index) =>
        clueHasModule(pool[index], seatModules[player]),
      );
      if (!hasOwn) return null;
    }
  }

  // 角色变体：优先让每名玩家拿到自己角色类型的线索；严格模式才强制。
  let roleCovered = Boolean(roleGroups);
  if (roleGroups) {
    for (let player = 0; player < playerCount; player += 1) {
      const hasRole = players[player].some((index) =>
        roleGroups[player].includes(pool[index].group),
      );
      if (!hasRole) {
        roleCovered = false;
        if (roleGroupsRequired) return null;
      }
    }
  }

  let duplicateTopics = 0;
  for (const playerTopics of topics) {
    duplicateTopics += Math.max(0, playerTopics.modules.size - 2);
    duplicateTopics += Math.max(0, playerTopics.zones.size - 2);
  }

  return {
    players,
    capRelaxed,
    duplicateTopics,
    ownModuleCovered: Boolean(seatModules),
    roleCovered,
  };
}

function generateClues({
  zones,
  candidates,
  trueIndex,
  playerCount,
  cluesPerPlayer,
  seatModules = null,
  roleGroups = null,
  roleGroupsRequired = false,
  rng,
}) {
  const targetSize = playerCount * cluesPerPlayer;
  const pool = buildCluePool({ zones, candidates, trueIndex });
  let best = null;
  let attempts = 0;

  for (let attempt = 0; attempt < 80; attempt += 1) {
    attempts += 1;
    const selection = selectClues(pool, candidates.length, targetSize, rng);
    if (!selection) continue;
    const critical = pruneClues(selection.selected, pool, candidates.length, rng);
    if (critical.length === 0) continue;
    const criticalMask = intersectMasks(
      critical.map((index) => pool[index].mask),
      candidates.length,
    );
    if (popcountMask(criticalMask) !== 1) continue;

    const distribution = distributeClues({
      critical,
      pool,
      candidateCount: candidates.length,
      playerCount,
      cluesPerPlayer,
      seatModules,
      roleGroups,
      roleGroupsRequired,
      rng,
    });
    if (!distribution) continue;

    const leaveOneOut = distribution.players.map((clues, player) => {
      const others = distribution.players.flatMap((list, other) =>
        other === player ? [] : list,
      );
      const mask = intersectMasks(
        others.map((index) => pool[index].mask),
        candidates.length,
      );
      return popcountMask(mask) === 1;
    });
    const criticalPerPlayer = distribution.players.map((clues) =>
      clues.filter((index) => critical.includes(index)).length,
    );
    const essentialPlayers = criticalPerPlayer.filter((count) => count > 0).length;
    const score =
      (leaveOneOut.some(Boolean) ? 0 : 1000) +
      essentialPlayers * 40 +
      distribution.duplicateTopics * 5 -
      (distribution.capRelaxed ? 30 : 0) +
      (distribution.ownModuleCovered ? 10 : 0) +
      (distribution.roleCovered ? 10 : 0);

    if (!best || score > best.score) {
      best = {
        ...distribution,
        critical,
        leaveOneOut,
        criticalPerPlayer,
        score,
        attempts,
      };
    }
    if (!leaveOneOut.some(Boolean) && essentialPlayers === playerCount) break;
  }

  if (!best) {
    throw new Error("clue generation failed");
  }

  const clueRecords = [];
  for (let player = 0; player < playerCount; player += 1) {
    for (const poolIndex of best.players[player]) {
      const clue = pool[poolIndex];
      clueRecords.push({
        id: `c${clueRecords.length}`,
        ownerSeat: player,
        kind: clue.kind,
        args: clue.args,
        text: clue.text,
        topics: clue.topics,
        group: clue.group,
        mask: clue.mask,
        shared: false,
      });
    }
  }

  return {
    clues: clueRecords,
    cluesPerPlayer,
    generation: {
      attempts: best.attempts,
      criticalCount: best.critical.length,
      criticalPerPlayer: best.criticalPerPlayer,
      leaveOneOut: best.leaveOneOut,
      capRelaxed: best.capRelaxed,
      duplicateTopics: best.duplicateTopics,
      ownModuleCovered: best.ownModuleCovered,
      roleCovered: best.roleCovered,
      poolSize: pool.length,
    },
  };
}

// ---------------------------------------------------------------------------
// 拼图生成
// ---------------------------------------------------------------------------

function generateAuthorities(playerCount, moduleCount, variant, rng) {
  const modules = shuffle(rng, range(moduleCount));
  if (moduleCount === 4) {
    if (playerCount !== 4) {
      throw new Error("4-module variant requires 4 players");
    }
    // 4p 4mod：每人独占一个模块，彻底消除纯支持位。
    return {
      authorities: modules.map((module) => [module]),
      seatModules: modules.slice(),
    };
  }
  if (playerCount === 2) {
    const seatWithTwo = randInt(rng, 0, 1);
    const result = [[], []];
    result[seatWithTwo] = [modules[0], modules[1]];
    result[1 - seatWithTwo] = [modules[2]];
    return { authorities: result, seatModules: null };
  }
  if (playerCount === 3) {
    return {
      authorities: [[modules[0]], [modules[1]], [modules[2]]],
      seatModules: null,
    };
  }
  if (playerCount === 4) {
    // 兼容旧 3mod 4p：共享模块 + 单人授权；仅用于对照，不是 4p 推荐。
    return {
      authorities: [[modules[0]], [modules[1]], [modules[2]], [modules[0]]],
      seatModules: null,
    };
  }
  throw new Error("playerCount must be 2..4");
}

function generatePuzzle(
  seed,
  playerCount,
  cluesPerPlayerOverride = null,
  variant = null,
) {
  const resolvedVariant = variant ?? (playerCount === 4 ? "4mod" : "3mod");
  const zoneCount = resolvedVariant === "3mod" ? 3 : 4;
  const moduleCount = zoneCount;
  // 3mod 保持旧 seed 流，确保 2p/3p 旧结果可复现；4mod/roles 使用独立命名空间。
  const rngSeed =
    resolvedVariant === "3mod"
      ? `puzzle:${seed}:${playerCount}`
      : `puzzle:${seed}:${playerCount}:${resolvedVariant}`;
  const rng = makeRng(rngSeed);
  const cluesPerPlayer =
    cluesPerPlayerOverride ??
    (playerCount === 2
      ? 3
      : playerCount === 3
        ? 2
        : resolvedVariant === "roles"
          ? 3
          : 2);

  const positions = [];
  for (let row = 0; row <= 4; row += 1) {
    for (let col = 0; col <= 4; col += 1) {
      positions.push({ r: row, c: col });
    }
  }
  const shuffledPositions = shuffle(rng, positions);
  const zonePositions = [];
  for (const position of shuffledPositions) {
    const overlaps = zonePositions.some(
      (other) =>
        !(
          position.r + 1 < other.r ||
          other.r + 1 < position.r ||
          position.c + 1 < other.c ||
          other.c + 1 < position.c
        ),
    );
    if (!overlaps) zonePositions.push(position);
    if (zonePositions.length === zoneCount) break;
  }
  if (zonePositions.length !== zoneCount) {
    throw new Error("zone placement failed");
  }
  zonePositions.sort((a, b) => a.r - b.r || a.c - b.c);

  const zones = zonePositions.map((position, index) => ({
    id: index,
    name: ZONE_NAMES[index],
    cells: zoneCells(position),
  }));

  const permanent = new Set();
  const obstacleTypes = new Map();
  const zoneCellKeys = new Set();
  for (const zone of zones) {
    for (const cell of zone.cells) zoneCellKeys.add(cellKey(cell));
  }

  // 每个区 50% 概率有一个永久障碍（最多 1 个，保证至少 3 个自由格）。
  for (const zone of zones) {
    if (rng() < 0.5) {
      const cell = zone.cells[randInt(rng, 0, 3)];
      permanent.add(cellKey(cell));
      obstacleTypes.set(cellKey(cell), rng() < 0.5 ? "rubble" : "leak");
    }
  }

  // 区域外再放 3–4 个永久障碍。
  const outside = [];
  for (let row = 0; row <= 5; row += 1) {
    for (let col = 0; col <= 5; col += 1) {
      const cell = { r: row, c: col };
      const key = cellKey(cell);
      if (!zoneCellKeys.has(key) && !permanent.has(key)) outside.push(cell);
    }
  }
  const shuffledOutside = shuffle(rng, outside);
  const outsideCount = 3 + (rng() < 0.5 ? 1 : 0);
  for (let index = 0; index < outsideCount; index += 1) {
    const cell = shuffledOutside[index];
    if (!cell) break;
    permanent.add(cellKey(cell));
    obstacleTypes.set(cellKey(cell), rng() < 0.5 ? "rubble" : "leak");
  }

  const freeCells = zones.map((zone) =>
    zone.cells
      .map((cell, index) => ({ cell, index }))
      .filter(({ cell }) => !permanent.has(cellKey(cell))),
  );
  if (freeCells.some((cells) => cells.length < 3)) {
    throw new Error("zone has fewer than 3 free cells");
  }

  const zm = shuffle(rng, range(moduleCount));
  const zc = freeCells.map(
    (cells) => cells[randInt(rng, 0, cells.length - 1)].index,
  );
  const solution = { zm, zc };
  const zoneRequirement = zones.map(() => randInt(rng, 0, 3));
  const orientation = range(moduleCount).map(() => randInt(rng, 0, 3));
  const { authorities, seatModules } = generateAuthorities(
    playerCount,
    moduleCount,
    resolvedVariant,
    rng,
  );
  const roleGroups =
    resolvedVariant === "roles"
      ? [
          ["placement", "cell"],
          ["alignment", "placement"],
          ["relation", "alignment"],
          ["cell", "relation"],
        ]
      : null;

  const { candidates, freeCells: candidateFreeCells, trueIndex } =
    enumerateCandidates(zones, permanent, solution, moduleCount, zoneCount);
  const clueResult = generateClues({
    zones,
    candidates,
    trueIndex,
    playerCount,
    cluesPerPlayer,
    seatModules,
    roleGroups,
    rng,
  });

  return {
    seed,
    variant: resolvedVariant,
    playerCount,
    zoneCount,
    moduleCount,
    seatModules,
    roleGroups,
    zones,
    permanent,
    obstacleTypes,
    freeCells: candidateFreeCells,
    solution,
    trueIndex,
    candidates,
    zoneRequirement,
    orientation,
    authorities,
    clues: clueResult.clues,
    cluesPerPlayer: clueResult.cluesPerPlayer,
    generation: clueResult.generation,
    leaks: [],
    permanentObstacleKeys: permanent,
  };
}

function generatePuzzleWithRetry(
  logicalSeed,
  playerCount,
  cluesPerPlayer = null,
  variant = null,
) {
  let best = null;
  let lastError = null;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const actualSeed = `${logicalSeed}:${attempt}`;
    let puzzle;
    try {
      puzzle = generatePuzzle(
        actualSeed,
        playerCount,
        cluesPerPlayer,
        variant,
      );
    } catch (error) {
      lastError = error;
      continue;
    }
    const fullMask = intersectMasks(
      puzzle.clues.map((clue) => clue.mask),
      puzzle.candidates.length,
    );
    const fullUnique = popcountMask(fullMask) === 1;
    const soloCount = puzzle.clues
      .filter((clue) => clue.ownerSeat >= 0)
      .reduce((counts, clue) => {
        counts[clue.ownerSeat] = counts[clue.ownerSeat] ?? [];
        counts[clue.ownerSeat].push(clue);
        return counts;
      }, {});
    let solo = false;
    for (let player = 0; player < playerCount; player += 1) {
      const playerClues = soloCount[player] ?? [];
      const mask = intersectMasks(
        playerClues.map((clue) => clue.mask),
        puzzle.candidates.length,
      );
      if (popcountMask(mask) === 1) solo = true;
    }
    const relaxed = !fullUnique || solo;
    const candidate = { puzzle, fullUnique, solo, relaxed };
    if (!best || (best.relaxed && !relaxed)) best = candidate;
    if (!relaxed) return puzzle;
  }
  if (!best) {
    throw lastError ?? new Error(`puzzle generation failed for ${logicalSeed}`);
  }
  return best.puzzle;
}

// ---------------------------------------------------------------------------
// 游戏状态与动作
// ---------------------------------------------------------------------------

function createBoard(puzzle, playerCount) {
  return {
    round: 1,
    turnIndex: 0,
    turnSeat: 0,
    phase: "playing",
    endReason: null,
    zones: puzzle.zones.map(() => ({ mark: null, module: null })),
    moduleLocation: Array.from({ length: puzzle.moduleCount }, () => -1),
    orientation: puzzle.orientation.slice(),
    leaks: [],
    pressure: 0,
    faults: 0,
    stats: {
      actions: {},
      bySeat: Array.from({ length: playerCount }, () => ({})),
      installsBySeat: Array.from({ length: playerCount }, () => 0),
      effectiveBySeat: Array.from({ length: playerCount }, () => 0),
      passes: 0,
      clueShares: 0,
      faults: 0,
      faultRotations: 0,
      targetBlockedRepairs: 0,
    },
    actionLog: [],
    firstAllInstalledRound: null,
    firstAllCorrectRound: null,
  };
}

function cloneBoard(board) {
  return {
    ...board,
    zones: board.zones.map((zone) => ({ ...zone })),
    moduleLocation: board.moduleLocation.slice(),
    orientation: board.orientation.slice(),
    leaks: board.leaks.map((leak) => ({ ...leak })),
    stats: {
      ...board.stats,
      actions: { ...board.stats.actions },
      bySeat: board.stats.bySeat.map((entry) => ({ ...entry })),
      installsBySeat: board.stats.installsBySeat.slice(),
      effectiveBySeat: board.stats.effectiveBySeat.slice(),
    },
    actionLog: board.actionLog.slice(),
  };
}

function boardSnapshot(board) {
  return {
    round: board.round,
    turnIndex: board.turnIndex,
    turnSeat: board.turnSeat,
    phase: board.phase,
    zones: board.zones.map((zone) => ({ ...zone })),
    moduleLocation: board.moduleLocation.slice(),
    orientation: board.orientation.slice(),
    leaks: board.leaks.map((leak) => ({ ...leak })),
    pressure: board.pressure,
    faults: board.faults,
  };
}

function isAuthorized(puzzle, seat, moduleIndex) {
  return puzzle.authorities[seat]?.includes(moduleIndex) ?? false;
}

function zoneIndexAtCell(puzzle, cell) {
  for (let zone = 0; zone < puzzle.zoneCount; zone += 1) {
    for (const candidate of puzzle.zones[zone].cells) {
      if (candidate.r === cell.r && candidate.c === cell.c) return zone;
    }
  }
  return -1;
}

function isCellFreeInBoard(puzzle, board, cell) {
  if (puzzle.permanent.has(cellKey(cell))) return false;
  return !board.leaks.some(
    (leak) => leak.r === cell.r && leak.c === cell.c,
  );
}

function applyBoardAction(board, action, puzzle, seat) {
  const next = cloneBoard(board);
  switch (action.type) {
    case "mark": {
      const zone = action.zone;
      const cellIndex = action.cell;
      if (
        !Number.isInteger(zone) ||
        zone < 0 ||
        zone >= puzzle.zoneCount
      ) {
        return { ok: false, error: "ZONE_NOT_FOUND" };
      }
      const zoneState = next.zones[zone];
      if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex > 3) {
        return { ok: false, error: "CELL_NOT_IN_ZONE" };
      }
      const cell = puzzle.zones[zone].cells[cellIndex];
      if (!cell || !isCellFreeInBoard(puzzle, next, cell)) {
        return { ok: false, error: "CELL_BLOCKED" };
      }
      if (zoneState.mark === cellIndex) {
        return { ok: false, error: "NO_CHANGE" };
      }
      zoneState.mark = cellIndex;
      // 如果该区已有模块，模块随标记移动到新格。
      if (zoneState.module !== null) {
        next.moduleLocation[zoneState.module] = zone;
      }
      return { ok: true, board: next };
    }

    case "place": {
      const moduleIndex = action.module;
      const zone = action.zone;
      if (
        !Number.isInteger(moduleIndex) ||
        moduleIndex < 0 ||
        moduleIndex >= puzzle.moduleCount
      ) {
        return { ok: false, error: "MODULE_NOT_FOUND" };
      }
      if (
        !Number.isInteger(zone) ||
        zone < 0 ||
        zone >= puzzle.zoneCount
      ) {
        return { ok: false, error: "ZONE_NOT_FOUND" };
      }
      const zoneState = next.zones[zone];
      if (zoneState.mark === null) {
        return { ok: false, error: "ZONE_NO_MARK" };
      }
      if (zoneState.module !== null) {
        return { ok: false, error: "ZONE_HAS_MODULE" };
      }
      if (next.moduleLocation[moduleIndex] === zone) {
        return { ok: false, error: "MODULE_ALREADY_THERE" };
      }
      const cell = puzzle.zones[zone].cells[zoneState.mark];
      if (!cell || !isCellFreeInBoard(puzzle, next, cell)) {
        return { ok: false, error: "CELL_BLOCKED" };
      }
      if (
        next.moduleLocation[moduleIndex] === -1 &&
        !isAuthorized(puzzle, seat, moduleIndex)
      ) {
        return { ok: false, error: "MODULE_NOT_AUTHORIZED" };
      }
      const sourceZone = next.moduleLocation[moduleIndex];
      if (sourceZone >= 0) {
        next.zones[sourceZone].module = null;
        next.zones[sourceZone].mark = null;
      }
      next.moduleLocation[moduleIndex] = zone;
      zoneState.module = moduleIndex;
      return { ok: true, board: next };
    }

    case "rotate": {
      const moduleIndex = action.module;
      if (
        !Number.isInteger(moduleIndex) ||
        moduleIndex < 0 ||
        moduleIndex >= puzzle.moduleCount
      ) {
        return { ok: false, error: "MODULE_NOT_FOUND" };
      }
      next.orientation[moduleIndex] = (next.orientation[moduleIndex] + 1) % 4;
      return { ok: true, board: next };
    }

    case "swap": {
      const a = action.a;
      const b = action.b;
      if (
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        a === b ||
        a < 0 ||
        b < 0 ||
        a >= puzzle.moduleCount ||
        b >= puzzle.moduleCount
      ) {
        return { ok: false, error: "INVALID_PAYLOAD" };
      }
      const locationA = next.moduleLocation[a];
      const locationB = next.moduleLocation[b];
      if (locationA === -1 && locationB === -1) {
        return { ok: false, error: "INVALID_PAYLOAD" };
      }
      if (locationA >= 0 && locationB >= 0 && locationA === locationB) {
        return { ok: false, error: "INVALID_PAYLOAD" };
      }
      if (locationA === -1 && !isAuthorized(puzzle, seat, a)) {
        return { ok: false, error: "MODULE_NOT_AUTHORIZED" };
      }
      if (locationB === -1 && !isAuthorized(puzzle, seat, b)) {
        return { ok: false, error: "MODULE_NOT_AUTHORIZED" };
      }
      next.moduleLocation[a] = locationB;
      next.moduleLocation[b] = locationA;
      if (locationA >= 0) next.zones[locationA].module = b;
      if (locationB >= 0) next.zones[locationB].module = a;
      return { ok: true, board: next };
    }

    case "repair": {
      if (action.target === "pressure") {
        if (next.pressure <= 0) return { ok: false, error: "NO_PRESSURE" };
        next.pressure -= 1;
        return { ok: true, board: next };
      }
      if (action.target === "leak") {
        const cell = action.cell;
        if (!cell) return { ok: false, error: "INVALID_PAYLOAD" };
        const index = next.leaks.findIndex(
          (leak) => leak.r === cell.r && leak.c === cell.c,
        );
        if (index < 0) return { ok: false, error: "NO_LEAK" };
        next.leaks.splice(index, 1);
        return { ok: true, board: next };
      }
      return { ok: false, error: "INVALID_PAYLOAD" };
    }

    case "pass": {
      return { ok: true, board: next };
    }

    default:
      return { ok: false, error: "UNKNOWN_ACTION" };
  }
}

function applyGameAction(board, action, puzzle, seat, shared) {
  if (action.type === "share") {
    const clue = puzzle.clues[action.clue];
    if (!clue || clue.ownerSeat !== seat) {
      return { ok: false, error: "CLUE_NOT_YOURS" };
    }
    if (shared[action.clue]) {
      return { ok: false, error: "CLUE_ALREADY_SHARED" };
    }
    const next = cloneBoard(board);
    shared[action.clue] = true;
    next.stats.clueShares += 1;
    return { ok: true, board: next };
  }
  return applyBoardAction(board, action, puzzle, seat);
}

function recordAction(board, action, seat, puzzle, beforeBoard = null) {
  const type = action.type;
  board.stats.actions[type] = (board.stats.actions[type] ?? 0) + 1;
  board.stats.bySeat[seat][type] = (board.stats.bySeat[seat][type] ?? 0) + 1;
  if (type === "pass") {
    board.stats.passes += 1;
  } else {
    board.stats.effectiveBySeat[seat] += 1;
  }
  if (type === "place") {
    board.stats.installsBySeat[seat] += 1;
  }
  if (type === "swap") {
    const previous = beforeBoard ?? board;
    const aWasCargo = previous.moduleLocation[action.a] === -1;
    const bWasCargo = previous.moduleLocation[action.b] === -1;
    if (aWasCargo || bWasCargo) board.stats.installsBySeat[seat] += 1;
  }
  const payload =
    type === "mark"
      ? { zone: action.zone, cell: action.cell }
      : type === "place"
        ? { module: action.module, zone: action.zone }
        : type === "rotate"
          ? { module: action.module }
          : type === "swap"
            ? { a: action.a, b: action.b }
            : type === "repair"
              ? {
                  target: action.target,
                  cell: action.cell ? { r: action.cell.r, c: action.cell.c } : null,
                }
              : type === "share"
                ? { clueText: puzzle.clues[action.clue]?.text ?? null }
                : null;
  board.actionLog.push({ round: board.round, seat, type, payload });
}

function applyFault(board, puzzle, faultIndex) {
  const rng = makeRng(`fault:${puzzle.seed}:${faultIndex}`);
  board.pressure += 1;
  board.faults += 1;
  board.stats.faults += 1;

  const candidates = [];
  for (let row = 0; row <= 5; row += 1) {
    for (let col = 0; col <= 5; col += 1) {
      const cell = { r: row, c: col };
      const key = cellKey(cell);
      if (puzzle.permanent.has(key)) continue;
      if (board.leaks.some((leak) => leak.r === row && leak.c === col)) continue;
      const occupied = board.zones.some((zone, zoneIndex) => {
        if (zone.mark === null) return false;
        const markedCell = puzzle.zones[zoneIndex].cells[zone.mark];
        return markedCell && markedCell.r === row && markedCell.c === col;
      });
      if (occupied) continue;
      candidates.push(cell);
    }
  }

  if (candidates.length > 0) {
    const zoneCandidates = candidates.filter(
      (cell) => zoneIndexAtCell(puzzle, cell) >= 0,
    );
    let cell;
    if (zoneCandidates.length > 0 && rng() < 0.5) {
      cell = zoneCandidates[randInt(rng, 0, zoneCandidates.length - 1)];
    } else {
      cell = candidates[randInt(rng, 0, candidates.length - 1)];
    }
    board.leaks.push(cell);
  }

  const installed = [];
  for (
    let moduleIndex = 0;
    moduleIndex < puzzle.moduleCount;
    moduleIndex += 1
  ) {
    if (board.moduleLocation[moduleIndex] >= 0) installed.push(moduleIndex);
  }
  if (installed.length > 0) {
    const moduleIndex = installed[randInt(rng, 0, installed.length - 1)];
    board.orientation[moduleIndex] = (board.orientation[moduleIndex] + 1) % 4;
    board.stats.faultRotations += 1;
  }
}

function isFaultRound(round, totalRounds) {
  return round % 2 === 0 && round < totalRounds;
}

function settleBoard(board, puzzle) {
  const targets = puzzle.zones.map((zone, zoneIndex) => {
    const installedModule = board.zones[zoneIndex].module;
    const cell = board.zones[zoneIndex].mark;
    const trueModule = puzzle.solution.zm[zoneIndex];
    const trueCell = puzzle.solution.zc[zoneIndex];
    const moduleOk = installedModule === trueModule;
    const cellOk = installedModule !== null && cell === trueCell;
    const orientationOk =
      installedModule !== null &&
      board.orientation[installedModule] === puzzle.zoneRequirement[zoneIndex];
    const correct = moduleOk && cellOk && orientationOk;
    return {
      zone: zoneIndex,
      zoneName: ZONE_NAMES[zoneIndex],
      module: installedModule,
      cell,
      trueModule,
      trueCell,
      moduleOk,
      cellOk,
      orientationOk,
      correct,
    };
  });
  const targetsCompleted = targets.filter((target) => target.correct).length;
  const won =
    targetsCompleted === puzzle.zoneCount && board.endReason !== "pressure";
  return {
    won,
    targetsCompleted,
    targets,
    pressure: board.pressure,
    faults: board.faults,
    roundsPlayed: board.round,
    endReason: board.endReason ?? (won ? "completed" : "rounds"),
    solution: puzzle.solution,
    zoneRequirement: puzzle.zoneRequirement,
  };
}

function finishRound(board, puzzle, totalRounds, faults) {
  if (faults && isFaultRound(board.round, totalRounds)) {
    applyFault(board, puzzle, board.faults);
    if (board.pressure >= 3) {
      board.phase = "finished";
      board.endReason = "pressure";
      return;
    }
  }
  if (board.round >= totalRounds) {
    board.phase = "finished";
    board.endReason = "rounds";
    return;
  }
  board.round += 1;
  board.turnIndex = 0;
  board.turnSeat = (board.round - 1) % puzzle.playerCount;
}

function advanceTurn(board, puzzle, totalRounds, playerCount, faults) {
  board.turnIndex += 1;
  if (board.turnIndex >= playerCount) {
    finishRound(board, puzzle, totalRounds, faults);
  } else {
    board.turnSeat = (board.round - 1 + board.turnIndex) % playerCount;
  }
}

// ---------------------------------------------------------------------------
// 机器人：信念、概率、动作评估
// ---------------------------------------------------------------------------

function clueMasksForPlayer(puzzle, seat, shared) {
  const masks = [];
  for (let index = 0; index < puzzle.clues.length; index += 1) {
    const clue = puzzle.clues[index];
    if (shared[index] || clue.ownerSeat === seat) {
      masks.push(clue.mask);
    }
  }
  return masks;
}

function teamClueMasks(puzzle, shared) {
  const masks = [];
  for (let index = 0; index < puzzle.clues.length; index += 1) {
    if (shared[index]) masks.push(puzzle.clues[index].mask);
  }
  return masks;
}

function beliefMask(puzzle, seat, shared, strategy) {
  const masks = [];
  if (strategy.communication === "free") {
    for (const clue of puzzle.clues) masks.push(clue.mask);
  } else if (
    strategy.communication === "action" ||
    strategy.communication === "reveal"
  ) {
    masks.push(...clueMasksForPlayer(puzzle, seat, shared));
  } else {
    for (let index = 0; index < puzzle.clues.length; index += 1) {
      if (puzzle.clues[index].ownerSeat === seat) masks.push(puzzle.clues[index].mask);
    }
  }
  return intersectMasks(masks, puzzle.candidates.length);
}

function evidenceWeight(candidate, board) {
  let weight = 1;
  for (let zone = 0; zone < board.zones.length; zone += 1) {
    const zoneState = board.zones[zone];
    if (zoneState.mark !== null && candidate.zc[zone] === zoneState.mark) {
      weight += 0.45;
    }
    if (zoneState.module !== null && candidate.zm[zone] === zoneState.module) {
      weight += 0.75;
    }
    if (
      zoneState.module !== null &&
      zoneState.mark !== null &&
      candidate.zm[zone] === zoneState.module &&
      candidate.zc[zone] === zoneState.mark
    ) {
      weight += 0.35;
    }
  }
  return weight;
}

function computeProbabilities(puzzle, mask, board) {
  const probabilities = Array.from({ length: puzzle.zoneCount }, () =>
    Array.from({ length: puzzle.moduleCount }, () => [0, 0, 0, 0]),
  );
  const cellProbabilities = Array.from({ length: puzzle.zoneCount }, () => [
    0, 0, 0, 0,
  ]);
  let total = 0;
  const count = puzzle.candidates.length;
  for (let index = 0; index < count; index += 1) {
    if (!maskHas(mask, index)) continue;
    const candidate = puzzle.candidates[index];
    const weight = evidenceWeight(candidate, board);
    total += weight;
    for (let zone = 0; zone < puzzle.zoneCount; zone += 1) {
      const moduleIndex = candidate.zm[zone];
      const cell = candidate.zc[zone];
      probabilities[zone][moduleIndex][cell] += weight;
      cellProbabilities[zone][cell] += weight;
    }
  }
  if (total <= 0) {
    return { probabilities, cellProbabilities, total: 0 };
  }
  for (let zone = 0; zone < puzzle.zoneCount; zone += 1) {
    for (
      let moduleIndex = 0;
      moduleIndex < puzzle.moduleCount;
      moduleIndex += 1
    ) {
      for (let cell = 0; cell < 4; cell += 1) {
        probabilities[zone][moduleIndex][cell] /= total;
      }
    }
    for (let cell = 0; cell < 4; cell += 1) {
      cellProbabilities[zone][cell] /= total;
    }
  }
  return { probabilities, cellProbabilities, total };
}

function boardScore(board, probabilities, cellProbabilities, puzzle) {
  let score = 0;
  for (let zone = 0; zone < puzzle.zoneCount; zone += 1) {
    const zoneState = board.zones[zone];
    if (zoneState.module !== null && zoneState.mark !== null) {
      const probability =
        probabilities[zone][zoneState.module][zoneState.mark] ?? 0;
      // 朝向用“距目标朝向的步数”做平滑评分，避免一次旋转暂时没对准就永远不转。
      const distance =
        (puzzle.zoneRequirement[zone] - board.orientation[zoneState.module] + 4) %
        4;
      const orientationFactor = 1 - 0.15 * distance;
      score += probability * orientationFactor;
    } else if (zoneState.mark !== null) {
      score += 0.15 * (cellProbabilities[zone][zoneState.mark] ?? 0);
    }
  }
  return score;
}

function enumerateActions(board, seat, puzzle, shared, strategy) {
  const actions = [];
  const add = (action) => actions.push(action);

  for (let zone = 0; zone < puzzle.zoneCount; zone += 1) {
    for (let cell = 0; cell < 4; cell += 1) {
      const globalCell = puzzle.zones[zone].cells[cell];
      if (!globalCell) continue;
      if (!isCellFreeInBoard(puzzle, board, globalCell)) continue;
      if (board.zones[zone].mark === cell) continue;
      add({ type: "mark", zone, cell });
    }
  }

  for (
    let moduleIndex = 0;
    moduleIndex < puzzle.moduleCount;
    moduleIndex += 1
  ) {
    for (let zone = 0; zone < puzzle.zoneCount; zone += 1) {
      if (board.zones[zone].mark === null) continue;
      if (board.zones[zone].module !== null) continue;
      if (board.moduleLocation[moduleIndex] === zone) continue;
      const globalCell = puzzle.zones[zone].cells[board.zones[zone].mark];
      if (!globalCell || !isCellFreeInBoard(puzzle, board, globalCell)) continue;
      if (
        board.moduleLocation[moduleIndex] === -1 &&
        !isAuthorized(puzzle, seat, moduleIndex)
      ) {
        continue;
      }
      add({ type: "place", module: moduleIndex, zone });
    }
  }

  for (
    let moduleIndex = 0;
    moduleIndex < puzzle.moduleCount;
    moduleIndex += 1
  ) {
    add({ type: "rotate", module: moduleIndex });
  }

  for (let a = 0; a < puzzle.moduleCount; a += 1) {
    for (let b = a + 1; b < puzzle.moduleCount; b += 1) {
      const locationA = board.moduleLocation[a];
      const locationB = board.moduleLocation[b];
      if (locationA === -1 && locationB === -1) continue;
      if (locationA >= 0 && locationB >= 0 && locationA === locationB) continue;
      if (locationA === -1 && !isAuthorized(puzzle, seat, a)) continue;
      if (locationB === -1 && !isAuthorized(puzzle, seat, b)) continue;
      add({ type: "swap", a, b });
    }
  }

  if (board.pressure > 0) add({ type: "repair", target: "pressure" });
  for (const leak of board.leaks) {
    add({ type: "repair", target: "leak", cell: { r: leak.r, c: leak.c } });
  }

  if (strategy.communication === "action" && strategy.sharePolicy !== "none") {
    const ownShared = puzzle.clues.filter(
      (clue, index) => clue.ownerSeat === seat && shared[index],
    ).length;
    const maxShares = strategy.maxSharesPerPlayer ?? Infinity;
    if (ownShared < maxShares) {
      for (let index = 0; index < puzzle.clues.length; index += 1) {
        if (puzzle.clues[index].ownerSeat === seat && !shared[index]) {
          add({ type: "share", clue: index });
        }
      }
    }
  }

  add({ type: "pass" });
  return actions;
}

function leakBlockProbability(puzzle, probabilities, cellProbabilities, leak) {
  let best = 0;
  for (let zone = 0; zone < puzzle.zoneCount; zone += 1) {
    const cellIndex = puzzle.zones[zone].cells.findIndex(
      (candidate) => candidate.r === leak.r && candidate.c === leak.c,
    );
    if (cellIndex >= 0) {
      best = Math.max(best, cellProbabilities[zone][cellIndex] ?? 0);
    }
  }
  return best;
}

function actionBonus(
  action,
  board,
  puzzle,
  probabilities,
  cellProbabilities,
  strategy,
  shared,
  totalRounds,
) {
  if (action.type === "repair" && action.target === "pressure") {
    return board.pressure >= 2 ? 0.9 : 0.15;
  }
  if (action.type === "repair" && action.target === "leak") {
    const block = leakBlockProbability(puzzle, probabilities, cellProbabilities, action.cell);
    return 0.45 * block;
  }
  if (action.type === "share" && strategy.communication === "action") {
    const before = popcountMask(teamMask(puzzle, shared));
    const nextShared = shared.slice();
    nextShared[action.clue] = true;
    const after = popcountMask(teamMask(puzzle, nextShared));
    if (after <= 0 || before <= after) return 0;
    const gain = Math.log2(before / after);
    const remaining = Math.max(0, totalRounds - board.round + 1) / totalRounds;
    return gain * 0.42 * remaining;
  }
  return 0;
}

function teamMask(puzzle, shared) {
  return intersectMasks(teamClueMasks(puzzle, shared), puzzle.candidates.length);
}

/** 结构化免费公开：每回合开始时，每名玩家免费公开 1 条线索。 */
function revealRound(board, puzzle, shared) {
  let before = popcountMask(teamMask(puzzle, shared));
  for (let seat = 0; seat < puzzle.playerCount; seat += 1) {
    const unshared = [];
    for (let index = 0; index < puzzle.clues.length; index += 1) {
      if (puzzle.clues[index].ownerSeat === seat && !shared[index]) {
        unshared.push(index);
      }
    }
    if (unshared.length === 0) continue;
    let best = null;
    for (const index of unshared) {
      const nextShared = shared.slice();
      nextShared[index] = true;
      const after = popcountMask(teamMask(puzzle, nextShared));
      const gain = before > 0 && after > 0 ? Math.log2(before / after) : 0;
      if (!best || gain > best.gain) best = { index, gain };
    }
    if (!best) continue;
    shared[best.index] = true;
    before = popcountMask(teamMask(puzzle, shared));
    board.stats.clueShares += 1;
    board.actionLog.push({
      round: board.round,
      seat,
      type: "reveal",
      payload: { clueText: puzzle.clues[best.index].text },
    });
  }
}

function chooseAction(board, seat, puzzle, shared, strategy, totalRounds) {
  const mask = beliefMask(puzzle, seat, shared, strategy);
  const { probabilities, cellProbabilities } = computeProbabilities(
    puzzle,
    mask,
    board,
  );
  const currentScore = boardScore(board, probabilities, cellProbabilities, puzzle);
  const actions = enumerateActions(board, seat, puzzle, shared, strategy);

  let bestAction = { type: "pass" };
  let bestScore = currentScore;
  let bestImprovement = 0;

  for (const action of actions) {
    if (action.type === "pass") {
      if (bestAction.type === "pass" && bestScore === currentScore) {
        // pass 保持为默认。
      }
      continue;
    }
    if (action.type === "share") {
      const score =
        currentScore +
        actionBonus(
          action,
          board,
          puzzle,
          probabilities,
          cellProbabilities,
          strategy,
          shared,
          totalRounds,
        );
      const improvement = score - currentScore;
      if (improvement > bestImprovement + 1e-9) {
        bestImprovement = improvement;
        bestScore = score;
        bestAction = action;
      }
      continue;
    }
    const result = applyBoardAction(board, action, puzzle, seat);
    if (!result.ok) continue;
    const score =
      boardScore(result.board, probabilities, cellProbabilities, puzzle) +
      actionBonus(
        action,
        board,
        puzzle,
        probabilities,
        cellProbabilities,
        strategy,
        shared,
        totalRounds,
      );
    const improvement = score - currentScore;
    if (improvement > bestImprovement + 1e-9) {
      bestImprovement = improvement;
      bestScore = score;
      bestAction = action;
    }
  }

  // 压力 2 时优先修压力，避免下一次故障直接失败。
  if (board.pressure >= 2 && board.pressure < 3) {
    const canRepairPressure = actions.some(
      (action) => action.type === "repair" && action.target === "pressure",
    );
    if (canRepairPressure) return { type: "repair", target: "pressure" };
  }

  return bestAction;
}

// ---------------------------------------------------------------------------
// 一局游戏
// ---------------------------------------------------------------------------

function playGame(puzzle, strategy, config) {
  const board = createBoard(puzzle, puzzle.playerCount);
  const shared = puzzle.clues.map(() => strategy.communication === "free");
  const totalRounds = config.rounds;
  const playerCount = puzzle.playerCount;
  let lastRevealRound = 0;

  while (board.phase === "playing") {
    if (
      strategy.communication === "reveal" &&
      board.turnIndex === 0 &&
      board.round !== lastRevealRound
    ) {
      revealRound(board, puzzle, shared);
      lastRevealRound = board.round;
    }
    const seat = board.turnSeat;
    const action = chooseAction(
      board,
      seat,
      puzzle,
      shared,
      strategy,
      totalRounds,
    );
    const beforeAction = board;
    const result = applyGameAction(board, action, puzzle, seat, shared);
    if (!result.ok) {
      // 理论上不应发生；退化为 pass，保证模拟继续。
      const fallback = applyGameAction(
        board,
        { type: "pass" },
        puzzle,
        seat,
        shared,
      );
      if (!fallback.ok) throw new Error(`pass failed: ${fallback.error}`);
      recordAction(fallback.board, { type: "pass" }, seat, puzzle, beforeAction);
      advanceTurn(
        fallback.board,
        puzzle,
        totalRounds,
        playerCount,
        config.faults !== false,
      );
      Object.assign(board, fallback.board);
      continue;
    }
    recordAction(result.board, action, seat, puzzle, beforeAction);
    const allInstalled = result.board.zones.every((zone) => zone.module !== null);
    if (allInstalled && result.board.firstAllInstalledRound === null) {
      result.board.firstAllInstalledRound = result.board.round;
    }
    const targetsNow = settleBoard(result.board, puzzle).targets;
    if (
      targetsNow.every((target) => target.correct) &&
      result.board.firstAllCorrectRound === null
    ) {
      result.board.firstAllCorrectRound = result.board.round;
    }
    advanceTurn(
      result.board,
      puzzle,
      totalRounds,
      playerCount,
      config.faults !== false,
    );
    Object.assign(board, result.board);
  }

  const settlement = settleBoard(board, puzzle);
  const effectiveTotal = board.stats.effectiveBySeat.reduce(
    (sum, value) => sum + value,
    0,
  );
  const maxSeatActions = Math.max(...board.stats.effectiveBySeat, 0);
  const maxSeatInstalls = Math.max(...board.stats.installsBySeat, 0);
  const totalInstalls = board.stats.installsBySeat.reduce(
    (sum, value) => sum + value,
    0,
  );

  return {
    strategy: strategy.id,
    playerCount,
    won: settlement.won,
    targetsCompleted: settlement.targetsCompleted,
    roundsPlayed: settlement.roundsPlayed,
    firstAllInstalledRound: board.firstAllInstalledRound,
    firstAllCorrectRound: board.firstAllCorrectRound,
    endReason: settlement.endReason,
    pressure: settlement.pressure,
    faults: settlement.faults,
    targets: settlement.targets,
    finalBoard: boardSnapshot(board),
    actionLog: board.actionLog,
    stats: board.stats,
    actionConcentration: effectiveTotal > 0 ? maxSeatActions / effectiveTotal : 0,
    installConcentration: totalInstalls > 0 ? maxSeatInstalls / totalInstalls : 0,
    maxSeatActions,
    maxSeatInstalls,
    totalInstalls,
  };
}

// ---------------------------------------------------------------------------
// 指标
// ---------------------------------------------------------------------------

function infoMetrics(puzzle, playerCount) {
  const count = puzzle.candidates.length;
  const allMaskValue = allMask(count);
  const playerMasks = [];
  const playerClues = Array.from({ length: playerCount }, () => []);
  for (const clue of puzzle.clues) {
    if (clue.ownerSeat >= 0 && clue.ownerSeat < playerCount) {
      playerClues[clue.ownerSeat].push(clue);
    }
  }
  for (let player = 0; player < playerCount; player += 1) {
    const mask = intersectMasks(
      playerClues[player].map((clue) => clue.mask),
      count,
    );
    playerMasks.push(mask);
  }
  const soloUnique = playerMasks.map((mask) => popcountMask(mask) === 1);
  const privateSizes = playerMasks.map((mask) => popcountMask(mask));
  const leaveOneOutUnique = playerMasks.map((_, player) => {
    const masks = [];
    for (let other = 0; other < playerCount; other += 1) {
      if (other === player) continue;
      for (const clue of playerClues[other]) masks.push(clue.mask);
    }
    return popcountMask(intersectMasks(masks, count)) === 1;
  });
  const pairUnique = [];
  for (let a = 0; a < playerCount; a += 1) {
    for (let b = a + 1; b < playerCount; b += 1) {
      const masks = [...playerClues[a], ...playerClues[b]].map(
        (clue) => clue.mask,
      );
      pairUnique.push(popcountMask(intersectMasks(masks, count)) === 1);
    }
  }
  const infoAll = Math.log2(count);
  const infoPerPlayer = privateSizes.map((size) => Math.log2(count / size));
  const infoSum = infoPerPlayer.reduce((sum, value) => sum + value, 0);
  const infoOverlap = infoAll > 0 ? Math.max(0, infoSum - infoAll) / infoAll : 0;
  return {
    candidateCount: count,
    soloUnique,
    leaveOneOutUnique,
    pairUnique,
    privateSizes,
    infoPerPlayer,
    infoAll,
    infoOverlap,
    fullMask: allMaskValue,
  };
}

function publicLayoutSignature(puzzle) {
  return JSON.stringify({
    zones: puzzle.zones.map((zone) => zone.cells),
    permanent: [...puzzle.permanent].sort(),
    obstacleTypes: [...puzzle.obstacleTypes.entries()].sort(),
    zoneRequirement: puzzle.zoneRequirement,
  });
}

function puzzleSignature(puzzle) {
  return JSON.stringify({
    layout: publicLayoutSignature(puzzle),
    solution: puzzle.solution,
    clues: puzzle.clues.map((clue) => ({
      owner: clue.ownerSeat,
      kind: clue.kind,
      args: clue.args,
    })),
  });
}

function clueSetSignature(puzzle) {
  return JSON.stringify(
    puzzle.clues.map((clue) => ({
      owner: clue.ownerSeat,
      kind: clue.kind,
      args: clue.args,
    })),
  );
}

function createAggregate() {
  return {
    games: 0,
    wins: 0,
    targets: 0,
    rounds: 0,
    firstAllInstalled: 0,
    firstAllInstalledCount: 0,
    firstAllCorrect: 0,
    firstAllCorrectCount: 0,
    pressureLoss: 0,
    roundsLoss: 0,
    passes: 0,
    clueShares: 0,
    actionConcentration: 0,
    installConcentration: 0,
    maxSeatShare: 0,
    dominantSeatGames: 0,
    totalInstalls: 0,
    seatsWithInstallSum: 0,
    zeroInstallGames: 0,
    failures: {
      missing: 0,
      module: 0,
      cell: 0,
      orientation: 0,
    },
    actions: {},
    installsBySeat: [],
  };
}

function addGameToAggregate(aggregate, game, playerCount) {
  aggregate.games += 1;
  if (game.won) aggregate.wins += 1;
  aggregate.targets += game.targetsCompleted;
  aggregate.rounds += game.roundsPlayed;
  if (game.firstAllInstalledRound !== null) {
    aggregate.firstAllInstalled += game.firstAllInstalledRound;
    aggregate.firstAllInstalledCount += 1;
  }
  if (game.firstAllCorrectRound !== null) {
    aggregate.firstAllCorrect += game.firstAllCorrectRound;
    aggregate.firstAllCorrectCount += 1;
  }
  if (game.endReason === "pressure") aggregate.pressureLoss += 1;
  else if (!game.won) aggregate.roundsLoss += 1;
  aggregate.passes += game.stats.passes;
  aggregate.clueShares += game.stats.clueShares;
  aggregate.actionConcentration += game.actionConcentration;
  aggregate.installConcentration += game.installConcentration;
  aggregate.totalInstalls += game.totalInstalls;
  aggregate.maxSeatShare = Math.max(aggregate.maxSeatShare, game.actionConcentration);
  const dominantThreshold = playerCount === 2 ? 0.6 : 0.5;
  if (game.actionConcentration >= dominantThreshold) {
    aggregate.dominantSeatGames += 1;
  }
  if (aggregate.installsBySeat.length === 0) {
    aggregate.installsBySeat = Array.from({ length: playerCount }, () => 0);
  }
  for (let seat = 0; seat < playerCount; seat += 1) {
    aggregate.installsBySeat[seat] += game.stats.installsBySeat[seat];
  }
  const seatsWithInstall = game.stats.installsBySeat.filter(
    (value) => value > 0,
  ).length;
  aggregate.seatsWithInstallSum += seatsWithInstall;
  if (seatsWithInstall < playerCount) aggregate.zeroInstallGames += 1;
  for (let zone = 0; zone < game.targets.length; zone += 1) {
    const target = game.targets[zone];
    if (target.correct) continue;
    if (target.module === null) aggregate.failures.missing += 1;
    else if (!target.moduleOk) aggregate.failures.module += 1;
    else if (!target.cellOk) aggregate.failures.cell += 1;
    else if (!target.orientationOk) aggregate.failures.orientation += 1;
  }
  for (const [type, count] of Object.entries(game.stats.actions)) {
    aggregate.actions[type] = (aggregate.actions[type] ?? 0) + count;
  }
}

function finalizeAggregate(aggregate) {
  const games = aggregate.games;
  const avg = (value) => (games > 0 ? value / games : 0);
  return {
    games,
    winRate: avg(aggregate.wins),
    avgTargets: avg(aggregate.targets),
    avgRounds: avg(aggregate.rounds),
    avgFirstAllInstalled:
      aggregate.firstAllInstalledCount > 0
        ? aggregate.firstAllInstalled / aggregate.firstAllInstalledCount
        : null,
    avgFirstAllCorrect:
      aggregate.firstAllCorrectCount > 0
        ? aggregate.firstAllCorrect / aggregate.firstAllCorrectCount
        : null,
    pressureLossRate: avg(aggregate.pressureLoss),
    roundsLossRate: avg(aggregate.roundsLoss),
    avgPasses: avg(aggregate.passes),
    avgClueShares: avg(aggregate.clueShares),
    avgActionConcentration: avg(aggregate.actionConcentration),
    avgInstallConcentration: avg(aggregate.installConcentration),
    maxSeatShare: aggregate.maxSeatShare,
    dominantSeatRate: avg(aggregate.dominantSeatGames),
    avgInstalls: avg(aggregate.totalInstalls),
    installsBySeat: aggregate.installsBySeat.map((value) => value / games),
    avgSeatsWithInstall: avg(aggregate.seatsWithInstallSum),
    zeroInstallRate: avg(aggregate.zeroInstallGames),
    failures: {
      missing: avg(aggregate.failures.missing),
      module: avg(aggregate.failures.module),
      cell: avg(aggregate.failures.cell),
      orientation: avg(aggregate.failures.orientation),
    },
    avgActions: Object.fromEntries(
      Object.entries(aggregate.actions).map(([type, count]) => [type, count / games]),
    ),
  };
}

// ---------------------------------------------------------------------------
// 实验
// ---------------------------------------------------------------------------

const STRATEGIES = [
  {
    id: "coop-free",
    communication: "free",
    sharePolicy: "none",
    label: "合作型（线索全公开）",
  },
  {
    id: "coop-reveal",
    communication: "reveal",
    sharePolicy: "none",
    label: "合作型（每回合免费公开 1 条线索）",
  },
  {
    id: "coop-cost",
    communication: "action",
    sharePolicy: "proactive",
    maxSharesPerPlayer: 2,
    label: "合作型（共享线索耗 1 动作，每人最多 2 条）",
  },
  {
    id: "conservative",
    communication: "none",
    sharePolicy: "none",
    label: "信息保守型（不主动共享）",
  },
];

function runExperiment({
  players,
  seeds,
  rounds,
  strategies = STRATEGIES,
  label = null,
  faults = true,
  cluesPerPlayer = null,
  variant = null,
}) {
  const aggregateByStrategy = new Map();
  const paired = {
    coopFreeWins: 0,
    coopRevealWins: 0,
    coopCostWins: 0,
    conservativeWins: 0,
    coopFreeOnly: 0,
    conservativeOnly: 0,
    coopFreeTargets: 0,
    conservativeTargets: 0,
  };
  const info = {
    seeds: 0,
    candidateCount: 0,
    candidateCountMin: Infinity,
    candidateCountMax: 0,
    soloUnique: 0,
    playerSlots: 0,
    leaveOneOutUnique: 0,
    pairUnique: 0,
    pairSlots: 0,
    privateBelief: 0,
    infoOverlap: 0,
    generationAttempts: 0,
    relaxed: 0,
    extraClueGames: 0,
    maxCluesSum: 0,
    ownModuleCluePlayers: 0,
    ownModuleSlots: 0,
    roleCluePlayers: 0,
    roleSlots: 0,
  };
  const replay = {
    publicLayouts: new Map(),
    puzzles: new Set(),
    clueSets: new Set(),
    candidateBuckets: new Map(),
    solutions: new Map(),
  };

  for (let seedIndex = 0; seedIndex < seeds; seedIndex += 1) {
    const logicalSeed = `coop-${String(seedIndex).padStart(4, "0")}`;
    const puzzle = generatePuzzleWithRetry(
      logicalSeed,
      players,
      cluesPerPlayer,
      variant,
    );
    const metrics = infoMetrics(puzzle, players);
    const fullMask = intersectMasks(
      puzzle.clues.map((clue) => clue.mask),
      puzzle.candidates.length,
    );
    const fullUnique = popcountMask(fullMask) === 1;

    info.seeds += 1;
    info.candidateCount += metrics.candidateCount;
    info.candidateCountMin = Math.min(info.candidateCountMin, metrics.candidateCount);
    info.candidateCountMax = Math.max(info.candidateCountMax, metrics.candidateCount);
    info.soloUnique += metrics.soloUnique.filter(Boolean).length;
    info.playerSlots += players;
    info.leaveOneOutUnique += metrics.leaveOneOutUnique.filter(Boolean).length;
    info.pairUnique += metrics.pairUnique.filter(Boolean).length;
    info.pairSlots += metrics.pairUnique.length;
    info.privateBelief +=
      metrics.privateSizes.reduce((sum, value) => sum + value, 0) / players;
    info.infoOverlap += metrics.infoOverlap;
    info.generationAttempts += puzzle.generation.attempts;
    info.relaxed += fullUnique && metrics.soloUnique.every((value) => !value) ? 0 : 1;
    const clueCounts = Array.from({ length: players }, (_, player) =>
      puzzle.clues.filter((clue) => clue.ownerSeat === player).length,
    );
    const maxClues = Math.max(...clueCounts);
    info.maxCluesSum += maxClues;
    if (maxClues > puzzle.cluesPerPlayer) info.extraClueGames += 1;

    if (puzzle.seatModules) {
      info.ownModuleSlots += players;
      for (let player = 0; player < players; player += 1) {
        const ownModule = puzzle.seatModules[player];
        const hasOwn = puzzle.clues.some(
          (clue) =>
            clue.ownerSeat === player &&
            clue.topics.includes(`m${ownModule}`),
        );
        if (hasOwn) info.ownModuleCluePlayers += 1;
      }
    }
    if (puzzle.roleGroups) {
      info.roleSlots += players;
      for (let player = 0; player < players; player += 1) {
        const groups = puzzle.roleGroups[player];
        const hasRole = puzzle.clues.some(
          (clue) =>
            clue.ownerSeat === player && groups.includes(clue.group),
        );
        if (hasRole) info.roleCluePlayers += 1;
      }
    }

    const layout = publicLayoutSignature(puzzle);
    replay.publicLayouts.set(layout, (replay.publicLayouts.get(layout) ?? 0) + 1);
    replay.puzzles.add(puzzleSignature(puzzle));
    replay.clueSets.add(clueSetSignature(puzzle));
    const bucket =
      metrics.candidateCount <= 384
        ? "<=384"
        : metrics.candidateCount <= 1024
          ? "385-1024"
          : metrics.candidateCount <= 2048
            ? "1025-2048"
            : metrics.candidateCount <= 4096
              ? "2049-4096"
              : "4097-6144";
    replay.candidateBuckets.set(bucket, (replay.candidateBuckets.get(bucket) ?? 0) + 1);
    const solutionKey = `${puzzle.solution.zm.join("")}/${puzzle.solution.zc.join("")}`;
    replay.solutions.set(solutionKey, (replay.solutions.get(solutionKey) ?? 0) + 1);

    const gameResults = new Map();
    for (const strategy of strategies) {
      const game = playGame(puzzle, strategy, { rounds, faults });
      gameResults.set(strategy.id, game);
      if (!aggregateByStrategy.has(strategy.id)) {
        aggregateByStrategy.set(strategy.id, createAggregate());
      }
      addGameToAggregate(aggregateByStrategy.get(strategy.id), game, players);
    }

    const freeWin = gameResults.get("coop-free")?.won ?? false;
    const revealWin = gameResults.get("coop-reveal")?.won ?? false;
    const costWin = gameResults.get("coop-cost")?.won ?? false;
    const conservativeWin = gameResults.get("conservative")?.won ?? false;
    if (freeWin) paired.coopFreeWins += 1;
    if (revealWin) paired.coopRevealWins += 1;
    if (costWin) paired.coopCostWins += 1;
    if (conservativeWin) paired.conservativeWins += 1;
    if (freeWin && !conservativeWin) paired.coopFreeOnly += 1;
    if (!freeWin && conservativeWin) paired.conservativeOnly += 1;
    paired.coopFreeTargets += gameResults.get("coop-free")?.targetsCompleted ?? 0;
    paired.conservativeTargets +=
      gameResults.get("conservative")?.targetsCompleted ?? 0;
  }

  const aggregates = {};
  for (const [id, aggregate] of aggregateByStrategy) {
    aggregates[id] = finalizeAggregate(aggregate);
  }

  const mostCommonLayout = Math.max(...replay.publicLayouts.values(), 0);
  const mostCommonSolution = Math.max(...replay.solutions.values(), 0);

  const resolvedVariant = variant ?? (players === 4 ? "4mod" : "3mod");
  const clueTarget =
    cluesPerPlayer ??
    (players === 2
      ? 3
      : players === 3
        ? 2
        : resolvedVariant === "roles"
          ? 3
          : 2);
  return {
    label: label ?? `${players}p/${rounds}r`,
    players,
    variant: resolvedVariant,
    rounds,
    seeds,
    cluesPerPlayer: clueTarget,
    strategies: strategies.map((strategy) => strategy.id),
    aggregates,
    paired: {
      ...paired,
      freeDelta: paired.coopFreeWins / seeds - paired.conservativeWins / seeds,
      revealDelta:
        paired.coopRevealWins / seeds - paired.conservativeWins / seeds,
      costDelta: paired.coopCostWins / seeds - paired.conservativeWins / seeds,
      freeTargetDelta: paired.coopFreeTargets / seeds - paired.conservativeTargets / seeds,
    },
    info: {
      seeds: info.seeds,
      avgCandidateCount: info.candidateCount / info.seeds,
      minCandidateCount: info.candidateCountMin,
      maxCandidateCount: info.candidateCountMax,
      soloSolveRate: info.soloUnique / Math.max(1, info.playerSlots),
      leaveOneOutUniqueRate:
        info.leaveOneOutUnique / Math.max(1, info.playerSlots),
      pairUniqueRate: info.pairUnique / Math.max(1, info.pairSlots),
      avgPrivateBelief: info.privateBelief / info.seeds,
      avgInfoOverlap: info.infoOverlap / info.seeds,
      avgGenerationAttempts: info.generationAttempts / info.seeds,
      relaxedRate: info.relaxed / info.seeds,
      extraClueRate: info.extraClueGames / info.seeds,
      avgMaxClues: info.maxCluesSum / info.seeds,
      ownModuleClueRate:
        info.ownModuleSlots > 0
          ? info.ownModuleCluePlayers / info.ownModuleSlots
          : null,
      roleClueRate:
        info.roleSlots > 0 ? info.roleCluePlayers / info.roleSlots : null,
    },
    replay: {
      uniquePublicLayouts: replay.publicLayouts.size,
      uniquePuzzles: replay.puzzles.size,
      uniqueClueSets: replay.clueSets.size,
      mostCommonPublicLayoutCount: mostCommonLayout,
      mostCommonPublicLayoutRate: mostCommonLayout / seeds,
      mostCommonSolutionCount: mostCommonSolution,
      mostCommonSolutionRate: mostCommonSolution / seeds,
      candidateBuckets: Object.fromEntries(
        [...replay.candidateBuckets.entries()].sort((a, b) => a[0].localeCompare(b[0])),
      ),
    },
  };
}

// ---------------------------------------------------------------------------
// 输出
// ---------------------------------------------------------------------------

function pct(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function num(value, digits = 2) {
  return Number(value).toFixed(digits);
}

function markdownTable(headers, rows) {
  const widths = headers.map((header, index) =>
    Math.max(
      header.length,
      ...rows.map((row) => String(row[index] ?? "").length),
    ),
  );
  const renderRow = (row) =>
    `| ${row.map((cell, index) => String(cell ?? "").padEnd(widths[index])).join(" | ")} |`;
  const lines = [renderRow(headers), `| ${widths.map((width) => "-".repeat(width)).join(" | ")} |`];
  for (const row of rows) lines.push(renderRow(row));
  return lines.join("\n");
}

function printExperiment(experiment) {
  const lines = [];
  lines.push(`## ${experiment.label}`);
  lines.push("");
  lines.push(
    markdownTable(
      [
        "策略",
        "胜率",
        "平均目标",
        "平均回合",
        "首次全装",
        "首次全对",
        "压力失败",
        "平均共享",
        "动作集中",
        "安装集中",
        "有安装座位",
        "零安装位局",
      ],
      experiment.strategies.map((id) => {
        const aggregate = experiment.aggregates[id];
        return [
          id,
          pct(aggregate.winRate),
          num(aggregate.avgTargets),
          num(aggregate.avgRounds),
          aggregate.avgFirstAllInstalled === null
            ? "—"
            : num(aggregate.avgFirstAllInstalled, 1),
          aggregate.avgFirstAllCorrect === null
            ? "—"
            : num(aggregate.avgFirstAllCorrect, 1),
          pct(aggregate.pressureLossRate),
          num(aggregate.avgClueShares),
          pct(aggregate.avgActionConcentration),
          pct(aggregate.avgInstallConcentration),
          num(aggregate.avgSeatsWithInstall, 1),
          pct(aggregate.zeroInstallRate),
        ];
      }),
    ),
  );
  lines.push("");
  lines.push(
    markdownTable(
      ["候选解", "单人独解", "留一唯一", "双人唯一", "私有信念", "信息重叠", "生成尝试", "放宽率"],
      [
        [
          `${num(experiment.info.avgCandidateCount, 1)} (${experiment.info.minCandidateCount}–${experiment.info.maxCandidateCount})`,
          pct(experiment.info.soloSolveRate),
          pct(experiment.info.leaveOneOutUniqueRate),
          pct(experiment.info.pairUniqueRate),
          num(experiment.info.avgPrivateBelief, 1),
          pct(experiment.info.avgInfoOverlap),
          num(experiment.info.avgGenerationAttempts),
          pct(experiment.info.relaxedRate),
        ],
      ],
    ),
  );
  lines.push("");
  lines.push(
    `- 线索：目标每人 ${experiment.cluesPerPlayer} 条（实际最大 ${num(experiment.info.avgMaxClues, 2)}；额外补线索局 ${pct(experiment.info.extraClueRate)}）。`,
  );
  lines.push(
    `- 信息覆盖：own module ${
      experiment.info.ownModuleClueRate === null
        ? "—"
        : pct(experiment.info.ownModuleClueRate)
    }；role ${
      experiment.info.roleClueRate === null
        ? "—"
        : pct(experiment.info.roleClueRate)
    }。`,
  );
  lines.push(
    `- 配对差（合作全公开 − 保守）：胜率 ${(experiment.paired.freeDelta * 100).toFixed(1)} 个百分点；完成目标 ${num(experiment.paired.freeTargetDelta)}。`,
  );
  lines.push(
    `- 配对差（每回合免费公开 − 保守）：胜率 ${(experiment.paired.revealDelta * 100).toFixed(1)} 个百分点。`,
  );
  lines.push(
    `- 配对差（共享耗动作 − 保守）：胜率 ${(experiment.paired.costDelta * 100).toFixed(1)} 个百分点。`,
  );
  lines.push(
    `- 同 seed 只有合作全公开赢：${experiment.paired.coopFreeOnly}；只有保守赢：${experiment.paired.conservativeOnly}。`,
  );
  lines.push(
    `- 重玩：公开布局 ${experiment.replay.uniquePublicLayouts}/${experiment.seeds}；完整谜题 ${experiment.replay.uniquePuzzles}/${experiment.seeds}；线索组合 ${experiment.replay.uniqueClueSets}/${experiment.seeds}；最常见布局 ${pct(experiment.replay.mostCommonPublicLayoutRate)}；候选解分桶 ${JSON.stringify(experiment.replay.candidateBuckets)}。`,
  );
  const failureRows = Object.entries(experiment.aggregates).map(([id, aggregate]) => [
    id,
    num(aggregate.failures.missing),
    num(aggregate.failures.module),
    num(aggregate.failures.cell),
    num(aggregate.failures.orientation),
    num(aggregate.avgPasses),
  ]);
  lines.push("");
  lines.push(
    markdownTable(
      ["策略", "缺失目标", "模块错", "格子错", "朝向错", "平均 pass"],
      failureRows,
    ),
  );
  lines.push("");
  return lines.join("\n");
}

function printSweep(results) {
  const lines = [];
  lines.push("## 参数敏感性");
  lines.push("");
  const rows = [];
  for (const experiment of results) {
    const free = experiment.aggregates["coop-free"];
    const conservative = experiment.aggregates.conservative;
    rows.push([
      experiment.label,
      pct(free.winRate),
      num(free.avgTargets),
      num(free.avgRounds),
      pct(free.pressureLossRate),
      pct(conservative.winRate),
      `${(experiment.paired.freeDelta * 100).toFixed(1)}pp`,
    ]);
  }
  lines.push(
    markdownTable(
      ["实验", "合作胜率", "合作目标", "合作回合", "压力失败", "保守胜率", "合作价值"],
      rows,
    ),
  );
  lines.push("");
  return lines.join("\n");
}

function printUsage() {
  const lines = [
    `用法：node scripts/coop-sim.mjs [options]`,
    "",
    "  --seeds=N        每组 seed 数（1–5000，默认 500）",
    "  --modes=2,4      人数（2/3/4，默认 2,3,4）",
    "  --rounds=N       回合数（6/8/10，默认 8）",
    "  --clues=N        每人私有线索数（1/2/3；默认 2p=3、3p=2、4p=4mod 2 / roles 3 / 3mod 2）",
    "  --variant=V      4p 变体：4mod（默认）/ roles / 3mod（旧支持位对照）",
    "  --no-faults      关闭故障/压力（仅用于对照）",
    "  --json           只输出 JSON",
    "  --sweep          运行参数敏感性矩阵（覆盖默认实验）",
    "  --self-test      运行生成/确定性自检",
    "  --debug          输出一个 seed 的完整对局（配合 --debug-seed/--debug-players/--debug-strategy）",
    "  --help           显示本帮助",
    "",
    "示例：",
    "  node scripts/coop-sim.mjs --seeds=1000",
    "  node scripts/coop-sim.mjs --modes=2,4 --seeds=500 --json",
    "  node scripts/coop-sim.mjs --sweep",
  ];
  return lines.join("\n");
}

function parseArgs(argv) {
  const options = {
    seeds: 500,
    modes: [2, 3, 4],
    rounds: 8,
    faults: true,
    json: false,
    sweep: false,
    selfTest: false,
    clues: null,
    variant: null,
    debug: false,
    debugSeed: "coop-0001",
    debugPlayers: 2,
    debugStrategy: "coop-free",
    help: false,
  };
  for (const argument of argv) {
    if (argument === "--json") options.json = true;
    else if (argument === "--sweep") options.sweep = true;
    else if (argument === "--self-test") options.selfTest = true;
    else if (argument === "--debug") options.debug = true;
    else if (argument.startsWith("--debug-seed=")) {
      options.debugSeed = argument.slice("--debug-seed=".length);
    } else if (argument.startsWith("--debug-players=")) {
      options.debugPlayers = Number(argument.slice("--debug-players=".length));
    } else if (argument.startsWith("--debug-strategy=")) {
      options.debugStrategy = argument.slice("--debug-strategy=".length);
    } else if (argument === "--help" || argument === "-h") options.help = true;
    else if (argument === "--no-faults") options.faults = false;
    else if (argument.startsWith("--seeds=")) {
      const value = Number(argument.slice("--seeds=".length));
      if (!Number.isInteger(value) || value < 1 || value > 5000) {
        throw new Error("--seeds must be an integer in 1..5000");
      }
      options.seeds = value;
    } else if (argument.startsWith("--modes=")) {
      const values = argument
        .slice("--modes=".length)
        .split(",")
        .map((value) => Number(value));
      if (
        values.length === 0 ||
        values.some((value) => ![2, 3, 4].includes(value))
      ) {
        throw new Error("--modes must be a comma-separated subset of 2,3,4");
      }
      options.modes = [...new Set(values)];
    } else if (argument.startsWith("--rounds=")) {
      const value = Number(argument.slice("--rounds=".length));
      if (![6, 8, 10].includes(value)) {
        throw new Error("--rounds must be 6, 8 or 10");
      }
      options.rounds = value;
    } else if (argument.startsWith("--clues=")) {
      const value = Number(argument.slice("--clues=".length));
      if (![1, 2, 3].includes(value)) {
        throw new Error("--clues must be 1, 2 or 3");
      }
      options.clues = value;
    } else if (argument.startsWith("--variant=")) {
      const value = argument.slice("--variant=".length);
      if (!["3mod", "4mod", "roles"].includes(value)) {
        throw new Error("--variant must be 3mod, 4mod or roles");
      }
      options.variant = value;
    } else {
      throw new Error(`unknown argument: ${argument}`);
    }
  }
  return options;
}

function assert(condition, message) {
  if (!condition) throw new Error(`self-test failed: ${message}`);
}

function selfTest() {
  for (const players of [2, 3, 4]) {
    const variant = players === 4 ? "4mod" : "3mod";
    for (let index = 1; index <= 3; index += 1) {
      const seed = `self-${players}-${index}`;
      const puzzle = generatePuzzleWithRetry(
        seed,
        players,
        null,
        variant,
      );
      assert(puzzle.candidates.length > 0, "candidates");
      assert(puzzle.trueIndex >= 0, "true candidate");
      const fullMask = intersectMasks(
        puzzle.clues.map((clue) => clue.mask),
        puzzle.candidates.length,
      );
      assert(popcountMask(fullMask) === 1, `full clues unique (${seed})`);
      for (const clue of puzzle.clues) {
        assert(maskHas(clue.mask, puzzle.trueIndex), `clue true (${seed}/${clue.id})`);
      }
      for (let player = 0; player < players; player += 1) {
        const playerClues = puzzle.clues.filter(
          (clue) => clue.ownerSeat === player,
        );
        assert(playerClues.length > 0, `player has clues (${seed}/${player})`);
        const mask = intersectMasks(
          playerClues.map((clue) => clue.mask),
          puzzle.candidates.length,
        );
        assert(popcountMask(mask) > 1, `player not solo (${seed}/${player})`);
        if (puzzle.seatModules) {
          assert(
            playerClues.some((clue) =>
              clue.topics.includes(`m${puzzle.seatModules[player]}`),
            ),
            `player has own-module clue (${seed}/${player})`,
          );
        }
      }
      const second = generatePuzzleWithRetry(
        seed,
        players,
        null,
        variant,
      );
      const signatureA = JSON.stringify({
        zones: puzzle.zones,
        permanent: [...puzzle.permanent].sort(),
        solution: puzzle.solution,
        clues: puzzle.clues.map((clue) => ({
          owner: clue.ownerSeat,
          kind: clue.kind,
          args: clue.args,
        })),
        authorities: puzzle.authorities,
      });
      const signatureB = JSON.stringify({
        zones: second.zones,
        permanent: [...second.permanent].sort(),
        solution: second.solution,
        clues: second.clues.map((clue) => ({
          owner: clue.ownerSeat,
          kind: clue.kind,
          args: clue.args,
        })),
        authorities: second.authorities,
      });
      assert(signatureA === signatureB, `determinism (${seed})`);
    }
  }

  for (const [players, variant] of [
    [2, "3mod"],
    [4, "4mod"],
  ]) {
    const puzzle = generatePuzzleWithRetry(
      `self-game-${players}`,
      players,
      null,
      variant,
    );
    for (const strategy of STRATEGIES) {
      const game = playGame(puzzle, strategy, { rounds: 8 });
      assert(
        game.targetsCompleted >= 0 &&
          game.targetsCompleted <= puzzle.zoneCount,
        "targets range",
      );
      assert(
        game.won ===
          (game.targetsCompleted === game.targets.length &&
            game.endReason !== "pressure"),
        "win consistency",
      );
    }
  }
  return "self-test passed";
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

function runMain(options) {
  const experiments = [];
  for (const players of options.modes) {
    const strategies = STRATEGIES;
    const variant =
      players === 4 ? (options.variant ?? "4mod") : "3mod";
    const experiment = runExperiment({
      players,
      seeds: options.seeds,
      rounds: options.rounds,
      strategies,
      label: `${players}p / ${options.rounds} 回合${
        players === 4 ? ` / ${variant}` : ""
      }`,
      faults: options.faults,
      cluesPerPlayer: options.clues,
      variant,
    });
    experiments.push(experiment);
  }
  return experiments;
}

function runSweep(options) {
  const seeds = Math.min(options.seeds, 300);
  const experiments = [];
  for (const players of [2, 4]) {
    for (const rounds of [6, 8, 10]) {
      const variant =
        players === 4 ? (options.variant ?? "4mod") : "3mod";
      experiments.push(
        runExperiment({
          players,
          seeds,
          rounds,
          label: `${players}p / ${rounds} 回合${
            players === 4 ? ` / ${variant}` : ""
          }${options.faults ? "" : " / 无故障"}`,
          faults: options.faults,
          cluesPerPlayer: options.clues,
          variant,
        }),
      );
    }
  }
  return experiments;
}

function runDebug(options) {
  const variant =
    options.debugPlayers === 4
      ? (options.variant ?? "4mod")
      : "3mod";
  const puzzle = generatePuzzleWithRetry(
    options.debugSeed,
    options.debugPlayers,
    options.clues,
    variant,
  );
  const strategy =
    STRATEGIES.find((entry) => entry.id === options.debugStrategy) ??
    STRATEGIES[0];
  const game = playGame(puzzle, strategy, {
    rounds: options.rounds,
    faults: options.faults,
  });
  const metrics = infoMetrics(puzzle, puzzle.playerCount);
  const fullMask = intersectMasks(
    puzzle.clues.map((clue) => clue.mask),
    puzzle.candidates.length,
  );
  const output = {
    seed: puzzle.seed,
    variant: puzzle.variant,
    playerCount: puzzle.playerCount,
    zoneCount: puzzle.zoneCount,
    moduleCount: puzzle.moduleCount,
    seatModules: puzzle.seatModules,
    zones: puzzle.zones.map((zone) => ({
      name: zone.name,
      cells: zone.cells,
      requirement: puzzle.zoneRequirement[zone.id],
    })),
    permanent: [...puzzle.permanent].sort(),
    authorities: puzzle.authorities,
    solution: puzzle.solution,
    candidateCount: puzzle.candidates.length,
    trueIndex: puzzle.trueIndex,
    fullBeliefSize: popcountMask(fullMask),
    playerBeliefSizes: metrics.privateSizes,
    initialOrientation: puzzle.orientation,
    cluesPerPlayer: puzzle.cluesPerPlayer,
    clues: puzzle.clues.map((clue) => ({
      id: clue.id,
      owner: clue.ownerSeat,
      text: clue.text,
      kind: clue.kind,
      args: clue.args,
    })),
    targets: game.targets,
    actionLog: game.actionLog,
    finalBoard: game.finalBoard,
    stats: game.stats,
    won: game.won,
  };
  console.log(JSON.stringify(output, null, 2));
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(printUsage());
    return;
  }
  if (options.selfTest) {
    console.log(selfTest());
    return;
  }
  if (options.debug) {
    runDebug(options);
    return;
  }

  const experiments = options.sweep ? runSweep(options) : runMain(options);
  const effectiveSeeds = options.sweep
    ? Math.min(options.seeds, 300)
    : options.seeds;
  const effectiveModes = options.sweep ? [2, 4] : options.modes;
  const output = {
    game: GAME_NAME,
    generator: "scripts/coop-sim.mjs",
    node: process.version,
    params: {
      seedsPerMode: effectiveSeeds,
      modes: effectiveModes,
      rounds: options.rounds,
      faults: options.faults,
      cluesPerPlayer: options.clues,
      variant4p: options.variant ?? "4mod",
      sweep: options.sweep,
    },
    experiments,
  };

  if (options.json) {
    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
    return;
  }

  const lines = [];
  lines.push(`# ${GAME_NAME} 模拟`);
  lines.push("");
  lines.push(
    "> 启发式 bot 模拟，不等同真人 playtest。所有随机来自 seed 派生 PRNG；不连接数据库/服务。",
  );
  lines.push("");
  lines.push(
    `参数：每组 ${effectiveSeeds} seeds；人数 ${effectiveModes.join("/")}；回合 ${options.rounds}；4p 变体 ${options.variant ?? "4mod"}；故障 ${options.faults ? "开启" : "关闭"}。`,
  );
  lines.push("");
  for (const experiment of experiments) {
    lines.push(printExperiment(experiment));
  }
  if (options.sweep) {
    lines.push(printSweep(experiments));
  }
  lines.push("## JSON");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(output, null, 2));
  lines.push("```");
  process.stdout.write(`${lines.join("\n")}\n`);
}

main();
