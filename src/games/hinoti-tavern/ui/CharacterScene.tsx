"use client";

import { FOCUS_RING } from "@/components/focus-ring";
import {
  getCharacterScene,
  isWarmChoice,
  type SceneCharacter,
} from "../rules/scenes";
import type { SceneChoice } from "../rules/types";

const CHARACTER_META: Record<
  SceneCharacter,
  {
    name: string;
    role: string;
    image: string;
    accent: string;
    glow: string;
  }
> = {
  mira: {
    name: "苍星美禄",
    role: "学生会长 · 委托与公共情报",
    image: "/games/hinoti-tavern/portraits/mira.webp",
    accent: "#d9b878",
    glow: "rgba(217,184,120,0.26)",
  },
  mizuori: {
    name: "照上水织",
    role: "S 级探索者 · 迷宫与风险",
    image: "/games/hinoti-tavern/portraits/mizuori.webp",
    accent: "#e08a7a",
    glow: "rgba(224,138,122,0.26)",
  },
  shiel: {
    name: "希耶儿",
    role: "DemonsGear 2 号 · 演算特化",
    image: "/games/hinoti-tavern/portraits/shiel.webp",
    accent: "#7fd8b0",
    glow: "rgba(127,216,176,0.24)",
  },
};

function dots(value: number) {
  return (
    <span className="inline-flex gap-1" aria-label={`关系 ${value} / 5`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className="size-1.5 rounded-full"
          style={{
            background: index < value ? "currentColor" : "rgba(255,255,255,0.18)",
          }}
        />
      ))}
    </span>
  );
}

export function CharacterScene({
  character,
  day,
  choices,
  relationship,
  onChoose,
  onClose,
}: {
  character: SceneCharacter;
  day: number;
  choices: readonly SceneChoice[];
  relationship: number;
  onChoose: (choiceId: string) => void;
  onClose: () => void;
}) {
  const scene = getCharacterScene(character, day, choices);
  const meta = CHARACTER_META[character];
  const previous = [...choices]
    .reverse()
    .find((entry) => entry.character === character);
  const previousOption = previous
    ? getCharacterScene(character, previous.day, choices).options.find(
        (option) => option.id === previous.choice,
      )
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="character-scene-title"
      aria-describedby="character-scene-body"
    >
      <div className="mx-auto flex min-h-full max-w-5xl items-center">
        <section className="grid w-full overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="relative isolate h-64 md:h-auto md:min-h-[560px]">
            <img
              src={meta.image}
              alt={meta.name}
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-[center_18%]"
            />
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(180deg, rgba(7,11,18,0.05) 0%, rgba(7,11,18,0.15) 45%, rgba(7,11,18,0.92) 100%), radial-gradient(70% 50% at 50% 30%, ${meta.glow}, transparent 70%)`,
              }}
            />
            <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-4">
              <span className="rounded-full border border-white/20 bg-black/25 px-3 py-1 text-[11px] tracking-[0.18em] text-white/80 backdrop-blur">
                第 {day} / 5 日
              </span>
              <span
                className="rounded-full border px-3 py-1 text-[11px]"
                style={{
                  color: meta.accent,
                  borderColor: `${meta.accent}66`,
                  background: "rgba(0,0,0,0.25)",
                }}
              >
                关系 {relationship} / 5
              </span>
            </div>
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
              <h2
                id="character-scene-title"
                className="font-display text-3xl font-semibold text-white"
              >
                {meta.name}
              </h2>
              <p className="mt-1 text-[12px] text-white/65">{meta.role}</p>
              <p
                className="mt-3 flex items-center gap-2 text-[11px]"
                style={{ color: meta.accent }}
              >
                <span className="tracking-[0.16em]">她记得的你</span>
                {dots(relationship)}
              </p>
            </div>
          </div>

          <div className="flex flex-col p-5 sm:p-7">
            <p
              className="text-[11px] tracking-[0.24em]"
              style={{ color: meta.accent }}
            >
              与她共度的第 {day} 夜
            </p>
            <h3 className="mt-2 font-display text-2xl font-medium leading-snug text-ink">
              {scene.title}
            </h3>
            <p
              id="character-scene-body"
              className="mt-3 text-[15px] leading-7 text-ink"
            >
              {scene.body}
            </p>

            {previousOption ? (
              <p
                className="mt-3 rounded-lg border px-3 py-2 text-[12px] leading-5"
                style={{
                  borderColor: `${meta.accent}44`,
                  background: `${meta.accent}12`,
                  color: meta.accent,
                }}
              >
                第 {previous?.day} 天，你选择的是「{previousOption.label}」。
                {isWarmChoice(character, previousOption.id)
                  ? "她一直记着。"
                  : "她把这当成你们之间的默契。"}
              </p>
            ) : null}

            <div className="mt-5 grid gap-2">
              {scene.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => onChoose(option.id)}
                  className={`group min-h-11 rounded-xl border border-line bg-surface-raised px-4 py-3 text-left transition-colors hover:border-white/25 hover:bg-white/5 ${FOCUS_RING}`}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-[15px] font-medium text-ink">
                      {option.label}
                    </span>
                    <span
                      className="h-px flex-1 opacity-0 transition-opacity group-hover:opacity-100"
                      style={{ background: meta.accent }}
                    />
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
              className={`mt-4 min-h-11 self-start rounded-full px-4 text-[14px] text-ink-muted hover:text-ink ${FOCUS_RING}`}
            >
              先不互动
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
