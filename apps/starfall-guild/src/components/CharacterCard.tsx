import { useState } from "react";
import { ITEMS, type CharacterDef } from "../game/content";
import {
  affectionLevel,
  canStarUp,
  formatPercent,
  starCostFor,
} from "../game/economy";
import type { SaveState } from "../game/types";
import { RARITY_STYLE } from "./rarity";

export function CharacterCard({
  character,
  save,
  onEquip,
  onStarUp,
  onOpen,
}: {
  character: CharacterDef;
  save: SaveState;
  onEquip: (id: string) => void;
  onStarUp: (id: string) => void;
  onOpen: (character: CharacterDef) => void;
}) {
  const ownedState = save.characters[character.id];
  const owned = ownedState?.owned ?? false;
  const [imageOk, setImageOk] = useState(true);
  const isActive = save.activeCharacter === character.id;
  const nextStar = ownedState?.stars ?? 0;
  const shardCost = starCostFor(character.id, nextStar);
  const canUp = canStarUp(save, character.id);

  return (
    <article
      className={`overflow-hidden rounded-2xl border ${
        owned ? "border-gold/25 bg-panel-2/80" : "border-white/5 bg-ink/40"
      }`}
    >
      <div className="relative h-40 overflow-hidden bg-gradient-to-b from-[#2c2318] to-ink">
        {imageOk ? (
          <img
            src={character.art.cardThumb ?? character.art.card}
            alt={character.name}
            loading="lazy"
            decoding="async"
            className={`h-full w-full object-cover object-[50%_12%] ${
              owned ? "" : "opacity-60 grayscale"
            }`}
            onError={() => setImageOk(false)}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-4xl text-parchment/15">
            ?
          </div>
        )}
        {!owned && (
          <span className="absolute right-3 top-2 rounded-full border border-parchment/15 bg-ink/60 px-2 py-0.5 text-[9px] text-parchment/45">
            未招募
          </span>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink/90 to-transparent" />
        <div className="absolute inset-x-3 bottom-2 flex items-end justify-between">
          <div>
            <p
              className={`font-display text-xl ${
                owned ? "text-parchment" : "text-parchment/45"
              }`}
            >
              {character.name}
            </p>
            <p className="text-[10px] text-parchment/50">
              {owned ? character.title : `等待契约 · ${character.race}`}
            </p>
          </div>
          <span
            className={`rounded-full border px-2 py-0.5 text-[9px] ${RARITY_STYLE[character.rarity]}`}
          >
            {character.rarity}
          </span>
        </div>
      </div>

      <div className="space-y-2 p-4">
        <p className="text-[11px] leading-5 text-parchment/50">
          {character.personality}
        </p>
        {owned && (
          <>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-parchment/40">星级</span>
              <span className="flex items-center gap-2 text-gold">
                <span>
                  {"★".repeat(ownedState?.stars ?? 0)}
                  {"☆".repeat(3 - (ownedState?.stars ?? 0))}
                </span>
                {canUp && (
                  <span className="rounded-full border border-moss/30 bg-moss/10 px-1.5 text-[9px] text-moss">
                    可升星
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-parchment/40">信物</span>
              <span className="text-parchment/70">
                {ownedState?.shards ?? 0} / {shardCost}
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-ink/70">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-300/60 to-gold/60"
                style={{
                  width: `${Math.min(100, ((ownedState?.shards ?? 0) / shardCost) * 100)}%`,
                }}
              />
            </div>
            <p className="text-[10px] leading-5 text-moss/80">
              {character.post.name}：{character.post.facilities
                .map((id) => ITEMS.find((item) => item.id === id)?.name)
                .filter(Boolean)
                .join(" / ")}{" "}
              +{formatPercent(character.post.bonus)}
            </p>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-parchment/40">好感度</span>
              <span className="text-parchment/70">
                Lv.{affectionLevel(ownedState?.affection ?? 0)} ·{" "}
                {ownedState?.affection ?? 0}/100
              </span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={isActive}
                onClick={() => onEquip(character.id)}
                className="min-h-10 flex-1 rounded-xl border border-gold/25 bg-gold/10 text-xs text-gold disabled:opacity-40"
              >
                {isActive ? "当前上阵" : "安排岗位"}
              </button>
              <button
                type="button"
                disabled={!canUp}
                onClick={() => onStarUp(character.id)}
                className="min-h-10 flex-1 rounded-xl border border-moss/30 bg-moss/10 text-xs text-moss disabled:opacity-35"
              >
                升星
              </button>
              <button
                type="button"
                onClick={() => onOpen(character)}
                className="min-h-10 rounded-xl border border-gold/15 px-3 text-xs text-parchment/50"
              >
                详情
              </button>
            </div>
          </>
        )}
        {!owned && (
          <button
            type="button"
            onClick={() => onOpen(character)}
            className="min-h-10 w-full rounded-xl border border-gold/15 text-xs text-parchment/50"
          >
            查看详情
          </button>
        )}
      </div>
    </article>
  );
}
