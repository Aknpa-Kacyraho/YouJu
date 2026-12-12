import { createNewSave, pull } from "../src/game/economy";
import type { PullResult, SaveState } from "../src/game/types";

const SINGLE_TRIALS = 100_000;
const TEN_TRIALS = 5_000;

let save: SaveState = createNewSave();
save.contracts = 10_000_000;
const counts: Record<string, number> = { UR: 0, SSR: 0, SR: 0, R: 0 };
let lastUr = 0;
let lastSsr = 0;
let lastHigh = 0;
let maxUrGap = 0;
let maxSsrGap = 0;
let maxHighGap = 0;
const urGaps: number[] = [];
const ssrGaps: number[] = [];

function noteCharacter(result: PullResult, index: number) {
  if (result.kind !== "character") return;
  counts[result.rarity] += 1;
  if (result.rarity === "UR") {
    const gap = index + 1 - lastUr;
    urGaps.push(gap);
    maxUrGap = Math.max(maxUrGap, gap);
    lastUr = index + 1;
  }
  if (result.rarity === "SSR") {
    const gap = index + 1 - lastSsr;
    ssrGaps.push(gap);
    maxSsrGap = Math.max(maxSsrGap, gap);
    lastSsr = index + 1;
  }
  if (result.rarity === "SSR" || result.rarity === "UR") {
    const gap = index + 1 - lastHigh;
    maxHighGap = Math.max(maxHighGap, gap);
    lastHigh = index + 1;
  }
}

for (let index = 0; index < SINGLE_TRIALS; index += 1) {
  const outcome = pull(save, 1);
  if (!outcome.ok) throw new Error(outcome.error);
  save = outcome.save;
  save.contracts += 10;
  noteCharacter(outcome.results[0], index);
}

const total = SINGLE_TRIALS;
const avg = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

let tenMissing = 0;
for (let index = 0; index < TEN_TRIALS; index += 1) {
  const outcome = pull(save, 10);
  if (!outcome.ok) throw new Error(outcome.error);
  save = outcome.save;
  save.contracts += 90;
  const hasSrPlus = outcome.results.some(
    (result) =>
      result.kind === "character" &&
      (result.rarity === "SR" ||
        result.rarity === "SSR" ||
        result.rarity === "UR"),
  );
  if (!hasSrPlus) tenMissing += 1;
}

console.log(
  JSON.stringify(
    {
      singleTrials: total,
      counts,
      rates: {
        UR: counts.UR / total,
        SSR: counts.SSR / total,
        SR: counts.SR / total,
        R: counts.R / total,
      },
      ur: {
        pulls: counts.UR,
        averageGap: avg(urGaps),
        maxGap: maxUrGap,
      },
      ssr: {
        pulls: counts.SSR,
        averageGap: avg(ssrGaps),
        maxGap: maxSsrGap,
      },
      highRarity: {
        maxGap: maxHighGap,
      },
      ten: {
        trials: TEN_TRIALS,
        missingSrPlus: tenMissing,
      },
    },
    null,
    2,
  ),
);

if (tenMissing > 0) process.exitCode = 1;
if (maxUrGap > 120) process.exitCode = 1;
if (maxHighGap > 60) process.exitCode = 1;
