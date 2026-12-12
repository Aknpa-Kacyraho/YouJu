import { useState } from "react";
import type { CharacterDef } from "../game/content";
import { monsterEvolutionStage } from "../game/economy";
import type { SaveState } from "../game/types";

export function MonsterCard({
  character,
  save,
  onOpen,
}: {
  character: CharacterDef;
  save: SaveState;
  onOpen: (character: CharacterDef) => void;
}) {
  const owned = save.characters[character.id]?.owned ?? false;
  const evolution = monsterEvolutionStage(save, character.id);
  const [imageOk, setImageOk] = useState(true);
  return (
    <button
      type="button"
      onClick={() => onOpen(character)}
      className={`relative aspect-[3/4] overflow-hidden rounded-xl border text-left transition hover:border-gold/40 ${
        owned ? "border-gold/25 bg-panel-2/80" : "border-white/8 bg-ink/40"
      }`}
    >
      {evolution > 0 && (
        <span className="absolute right-1.5 top-1.5 z-10 rounded-full border border-gold/30 bg-ink/85 px-1.5 text-[9px] text-gold">
          ★{evolution}
        </span>
      )}
      {owned && imageOk ? (
        <img
          src={character.art.avatar}
          alt={character.name}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
          onError={() => setImageOk(false)}
        />
      ) : imageOk ? (
        <img
          src={character.art.avatar}
          alt={character.name}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover opacity-50 grayscale"
          onError={() => setImageOk(false)}
        />
      ) : (
        <div className="flex h-full items-center justify-center text-3xl text-parchment/15">
          ?
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/10 to-transparent" />
      <div className="absolute inset-x-2 bottom-1.5">
        <p
          className={`truncate font-display text-sm ${
            owned ? "text-parchment" : "text-parchment/45"
          }`}
        >
          {character.name}
        </p>
        <div className="flex items-center justify-between text-[9px]">
          <span className="truncate text-slate-300/70">
            {owned ? character.race : "未收集"}
          </span>
          <span className="shrink-0 rounded-full border border-slate-400/30 px-1.5 text-slate-200/80">
            R
          </span>
        </div>
      </div>
    </button>
  );
}
