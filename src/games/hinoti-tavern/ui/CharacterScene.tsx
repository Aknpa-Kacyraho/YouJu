"use client";

import { FOCUS_RING } from "@/components/focus-ring";
import {
  getCharacterScene,
  type SceneCharacter,
} from "../rules/scenes";

const CHARACTER_META: Record<
  SceneCharacter,
  { name: string; role: string; image: string }
> = {
  mira: {
    name: "苍星美禄",
    role: "学生会长 · 委托与公共情报",
    image: "/games/hinoti-tavern/portraits/mira.png",
  },
  mizuori: {
    name: "照上水织",
    role: "S 级探索者 · 迷宫与风险",
    image: "/games/hinoti-tavern/portraits/mizuori.png",
  },
  shiel: {
    name: "希耶儿",
    role: "DemonsGear 2 号 · 演算特化",
    image: "/games/hinoti-tavern/portraits/shiel.svg",
  },
};

export function CharacterScene({
  character,
  day,
  onChoose,
  onClose,
}: {
  character: SceneCharacter;
  day: number;
  onChoose: (choiceId: string) => void;
  onClose: () => void;
}) {
  const scene = getCharacterScene(character, day);
  const meta = CHARACTER_META[character];

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="character-scene-title"
    >
      <section className="w-full max-w-2xl overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        <div className="grid sm:grid-cols-[220px_minmax(0,1fr)]">
          <div className="relative min-h-64 bg-surface-raised sm:min-h-full">
            <img
              src={meta.image}
              alt={meta.name}
              className="absolute inset-0 h-full w-full object-cover object-top"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-surface via-surface/60 to-transparent p-4 pt-14">
              <h2 id="character-scene-title" className="text-xl font-medium text-ink">
                {meta.name}
              </h2>
              <p className="text-[11px] text-ink-muted">{meta.role}</p>
            </div>
          </div>
          <div className="p-5">
            <p className="text-xs tracking-[0.22em] text-brand">
              第 {day} 日 · {scene.title}
            </p>
            <p className="mt-3 text-[15px] leading-7 text-ink">{scene.body}</p>
            <div className="mt-5 grid gap-2">
              {scene.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => onChoose(option.id)}
                  className={`min-h-11 rounded-xl border border-line px-4 py-3 text-left transition-colors hover:border-brand/50 hover:bg-brand/5 ${FOCUS_RING}`}
                >
                  <span className="block text-[15px] font-medium text-ink">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-ink-muted">
                    {option.hint}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`mt-4 min-h-11 rounded-full px-4 text-[14px] text-ink-muted hover:text-ink ${FOCUS_RING}`}
            >
              先不互动
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
