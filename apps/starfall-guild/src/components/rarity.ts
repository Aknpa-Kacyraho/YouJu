import type { Rarity } from "../game/content";

export const RARITY_STYLE: Record<Rarity, string> = {
  R: "border-slate-400/30 bg-slate-500/10 text-slate-200",
  SR: "border-violet-400/40 bg-violet-500/10 text-violet-200",
  SSR: "border-gold/50 bg-gold/10 text-gold",
  UR: "border-fuchsia-300/50 bg-gradient-to-r from-gold/15 via-fuchsia-300/10 to-sky-300/15 text-white",
};
