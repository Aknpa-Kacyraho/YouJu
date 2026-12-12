#!/usr/bin/env node
/**
 * 《星渡公会》长期经济模拟器 v3（本地原型，不接入 src）
 *
 * 目标曲线（慢膨胀、长期运营）：
 * - 第 1 天：3-4 件设施
 * - 第 7 天：8-10 件
 * - 第 30 天：10-12 件，仍未买完
 * - 第 90 天：13-14 件，后期道具开始成为目标
 * - 第 180 天：仍不会无限膨胀（设施有等级上限、离线有上限）
 *
 * 运行：node tools/idle-sim/sim.mjs [days]
 */

const DAYS = Math.max(30, Number(process.argv[2] ?? 180));
const ONLINE_SECONDS = 10 * 60;
const OFFLINE_SECONDS = 8 * 60 * 60;
const OFFLINE_EFFICIENCY = 0.35;
const BASE_OFFLINE_CAP = 6 * 60 * 60;
const NEW_PLAYER_GOLD = 1200;
const LYSIA_GLOBAL = 0.08;
const LYSIA_POST = 0.12;
const LYSIA_POST_FACILITIES = new Set(["hall", "board"]);

// 价格与收益按“回本时间逐渐拉长”设计：
// 早期设施 1-3 小时回本，中期 6-10 小时，后期道具 20-60 小时。
const ITEMS = [
  { id: "hall", name: "接待大厅", type: "facility", price: 100, unlock: 0, base: 36, max: 16 },
  { id: "board", name: "委托公告板", type: "facility", price: 180, unlock: 50, base: 72, max: 16 },
  { id: "dorm", name: "冒险者宿舍", type: "facility", price: 320, unlock: 100, base: 126, max: 14 },
  { id: "warehouse", name: "物资仓库", type: "facility", price: 560, unlock: 200, base: 216, max: 14 },
  { id: "alchemy", name: "炼金工坊", type: "facility", price: 950, unlock: 500, base: 360, max: 12 },
  { id: "lab", name: "魔法研究室", type: "facility", price: 1600, unlock: 1000, base: 585, max: 12 },
  { id: "training", name: "训练场", type: "facility", price: 2700, unlock: 2000, base: 930, max: 10 },
  { id: "restaurant", name: "冒险者餐厅", type: "facility", price: 4500, unlock: 3000, base: 1440, max: 10 },
  { id: "compass", name: "魔法罗盘", type: "tool", price: 88000, unlock: 72000, global: 0.04 },
  { id: "backpack", name: "远征背包", type: "tool", price: 168000, unlock: 140000, global: 0.02 },
  { id: "auto-book", name: "自动整理魔法书", type: "tool", price: 320000, unlock: 270000, global: 0.04 },
  { id: "watch", name: "冒险者怀表", type: "tool", price: 620000, unlock: 540000, offlineCap: 1.5 * 3600 },
  { id: "badge", name: "初代公会徽章", type: "relic", price: 1200000, unlock: 1050000, global: 0.04 },
  { id: "hourglass", name: "时之沙漏", type: "relic", price: 2400000, unlock: 2100000, offlineCap: 1.5 * 3600 },
];

function createState() {
  return {
    gold: NEW_PLAYER_GOLD,
    totalEarned: 0,
    items: new Map(), // id -> level
    time: 0,
    log: [],
  };
}

function owned(state, id) {
  return state.items.has(id);
}

function level(state, id) {
  return state.items.get(id) ?? -1;
}

function globalBonus(state) {
  let bonus = LYSIA_GLOBAL;
  for (const item of ITEMS) {
    if (owned(state, item.id) && item.global) bonus += item.global;
  }
  return bonus;
}

function totalRatePerHour(state) {
  const global = globalBonus(state);
  let total = 0;
  for (const item of ITEMS) {
    if (item.type !== "facility" || !owned(state, item.id)) continue;
    const post = LYSIA_POST_FACILITIES.has(item.id) ? LYSIA_POST : 0;
    total += item.base * Math.pow(1.25, level(state, item.id)) * (1 + global + post);
  }
  return total;
}

function ratePerSecond(state) {
  return totalRatePerHour(state) / 3600;
}

function offlineCap(state) {
  let cap = BASE_OFFLINE_CAP;
  for (const item of ITEMS) {
    if (owned(state, item.id) && item.offlineCap) cap += item.offlineCap;
  }
  return cap;
}

function facilityCount(state) {
  return ITEMS.filter((item) => item.type === "facility" && owned(state, item.id)).length;
}

function upgradeCost(state, item) {
  return Math.ceil(item.price * Math.pow(1.65, level(state, item.id)));
}

function nextAction(state) {
  const unowned = ITEMS
    .filter((item) => !owned(state, item.id) && state.totalEarned >= item.unlock)
    .sort((a, b) => a.price - b.price);
  if (unowned.length > 0 && state.gold >= unowned[0].price) {
    return { kind: "buy", item: unowned[0] };
  }

  // 前期优先攒钱买设施，不强化；买完 4 件后允许强化
  if (facilityCount(state) < 4) return null;

  const upgrades = ITEMS
    .filter((item) => item.type === "facility" && owned(state, item.id))
    .filter((item) => level(state, item.id) < item.max)
    .map((item) => ({ kind: "upgrade", item, cost: upgradeCost(state, item) }))
    .filter((entry) => state.gold >= entry.cost)
    .sort((a, b) => a.cost - b.cost);

  // 保留 70% 金币用于购买下一件新物品，避免过度强化
  const nextItem = ITEMS
    .filter((item) => !owned(state, item.id) && state.totalEarned >= item.unlock)
    .sort((a, b) => a.price - b.price)[0];
  const reserve = nextItem ? nextItem.price * 0.7 : 0;
  const affordable = upgrades.filter((entry) => state.gold - entry.cost >= reserve);
  return affordable[0] ?? null;
}

function applyAction(state, action) {
  if (action.kind === "buy") {
    state.gold -= action.item.price;
    state.items.set(action.item.id, 0);
    state.log.push({ t: state.time, type: "buy", name: action.item.name, price: action.item.price });
    return;
  }
  state.gold -= action.cost;
  state.items.set(action.item.id, level(state, action.item.id) + 1);
  state.log.push({ t: state.time, type: "upgrade", name: action.item.name, cost: action.cost, level: level(state, action.item.id) });
}

function online(state, seconds) {
  for (let i = 0; i < seconds; i += 1) {
    const gain = ratePerSecond(state);
    state.gold += gain;
    state.totalEarned += gain;
    state.time += 1;
    let action = nextAction(state);
    while (action) {
      applyAction(state, action);
      action = nextAction(state);
    }
  }
}

function offline(state, seconds) {
  const effective = Math.min(seconds, offlineCap(state));
  const gain = ratePerSecond(state) * effective * OFFLINE_EFFICIENCY;
  state.gold += gain;
  state.totalEarned += gain;
  state.time += seconds;
  state.log.push({ t: state.time, type: "offline", seconds, effective, gain });
}

function dailyBonus(state) {
  const gold = Math.max(100, Math.round(ratePerSecond(state) * 600));
  state.gold += gold;
  state.totalEarned += gold;
  return gold;
}

function snapshot(state, day) {
  return {
    day,
    gold: Math.round(state.gold),
    totalEarned: Math.round(state.totalEarned),
    owned: state.items.size,
    facilities: facilityCount(state),
    ratePerHour: Math.round(totalRatePerHour(state)),
    ratePerSecond: +ratePerSecond(state).toFixed(2),
  };
}

function run() {
  const state = createState();
  const daily = [];

  const SECOND_OFFLINE = 24 * 3600 - 2 * ONLINE_SECONDS - OFFLINE_SECONDS;
  dailyBonus(state);
  online(state, ONLINE_SECONDS);
  const firstSession = snapshot(state, 0);
  const firstLog = state.log.filter(
    (entry) => entry.type === "buy" || entry.type === "upgrade",
  );
  offline(state, OFFLINE_SECONDS);
  online(state, ONLINE_SECONDS);
  offline(state, SECOND_OFFLINE);
  daily.push(snapshot(state, 1));

  for (let day = 2; day <= DAYS; day += 1) {
    dailyBonus(state);
    online(state, ONLINE_SECONDS);
    offline(state, OFFLINE_SECONDS);
    online(state, ONLINE_SECONDS);
    offline(state, SECOND_OFFLINE);
    daily.push(snapshot(state, day));
  }

  console.log("=== 首日 10 分钟 ===");
  console.log(JSON.stringify(firstSession, null, 2));
  console.log("首日 10 分钟购买/强化：");
  for (const entry of firstLog) {
    console.log(`  [${entry.type}] ${entry.name} - ${entry.price ?? entry.cost}`);
  }

  console.log("\n=== 关键日期 ===");
  console.log("day | 金币 | 累计收入 | 物品 | 设施 | 产出/小时 | 产出/秒");
  const keyDays = [1, 2, 3, 7, 14, 30, 60, 90, 120, 180].filter((day) => day <= DAYS);
  for (const day of keyDays) {
    const row = daily[day - 1];
    console.log(`${row.day} | ${row.gold} | ${row.totalEarned} | ${row.owned} | ${row.facilities} | ${row.ratePerHour} | ${row.ratePerSecond}`);
  }

  const final = daily[daily.length - 1];
  console.log("\n=== 最终 ===");
  console.log(`物品 ${state.items.size}/14，设施 ${facilityCount(state)}/8`);
  console.log(`总产出 ${Math.round(totalRatePerHour(state))}/小时`);
  console.log(`累计收入 ${final.totalEarned}，持有金币 ${final.gold}`);
  const buys = state.log.filter((e) => e.type === "buy");
  const upgrades = state.log.filter((e) => e.type === "upgrade");
  console.log(`购买 ${buys.length} 次，强化 ${upgrades.length} 次`);
  const lastBuy = buys[buys.length - 1];
  console.log(`最后一件购买：${lastBuy ? `${lastBuy.name}（第 ${Math.ceil(lastBuy.t / 86400)} 天）` : "无"}`);
}

run();
