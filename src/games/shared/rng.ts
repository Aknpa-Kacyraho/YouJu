export interface RngState {
  /** 初始种子，由平台加密随机生成。 */
  seed: string;
  /** 已抽取次数；每次抽取递增，保证可重放。 */
  counter: number;
}

export interface RngStep {
  value: number;
  next: RngState;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mix32(input: number): number {
  let value = input >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  value ^= value >>> 16;
  return value >>> 0;
}

/**
 * 可序列化、确定性的 PRNG。相同 seed/counter 必得相同结果。
 * 禁止在游戏逻辑里直接使用 Math.random()。
 */
export function nextFloat(rng: RngState): RngStep {
  const next: RngState = { seed: rng.seed, counter: rng.counter + 1 };
  const mixed = mix32(fnv1a(`${rng.seed}:${rng.counter}`));
  return {
    value: mixed / 0x1_0000_0000,
    next,
  };
}

/** 闭区间 [min, max] 的确定性整数。 */
export function nextInt(rng: RngState, min: number, max: number): RngStep & { next: RngState } {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
    throw new Error("nextInt requires integer range with max >= min");
  }

  const step = nextFloat(rng);
  const range = max - min + 1;
  const value = min + Math.floor(step.value * range);

  return {
    value: Math.min(max, value),
    next: step.next,
  };
}

/** 从数组中确定性地取一项；空数组抛错。 */
export function pick<T>(rng: RngState, items: readonly T[]): { value: T; next: RngState } {
  if (items.length === 0) throw new Error("pick requires a non-empty array");
  const step = nextInt(rng, 0, items.length - 1);
  const value = items[step.value];
  if (value === undefined) throw new Error("pick index out of range");
  return { value, next: step.next };
}
