import { useState } from "react";
import { CHARACTER_BY_ID, type EventStory } from "../game/content";

export function EventStoryModal({
  story,
  viewed,
  rewardClaimed,
  onClose,
  onCompleteChapter,
  onClaimReward,
}: {
  story: EventStory;
  viewed: string[];
  rewardClaimed: boolean;
  onClose: () => void;
  onCompleteChapter: (chapterId: string) => void;
  onClaimReward: () => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const character = CHARACTER_BY_ID.get(story.characterId) ?? null;
  const active = story.chapters.find((chapter) => chapter.id === activeId) ?? null;
  const allViewed = story.chapters.every((chapter) => viewed.includes(chapter.id));
  const rewardParts = [`金币 +${story.reward.gold}`];
  if (story.reward.starlight) {
    rewardParts.push(`星缘契约 +${story.reward.starlight}`);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${story.title}活动剧情`}
    >
      <div className="gold-frame max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-3xl bg-panel">
        <div className="relative h-40 overflow-hidden">
          {character && (
            <img
              src={character.art.stage}
              alt={character.name}
              className="absolute inset-0 h-full w-full object-cover object-[50%_12%]"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-panel via-ink/40 to-transparent" />
          <div className="absolute bottom-3 left-4 flex items-center gap-2">
            {character && (
              <img
                src={character.art.avatar}
                alt=""
                className="h-10 w-10 rounded-full border border-gold/30 object-cover"
              />
            )}
            <div>
              <p className="text-[9px] tracking-[0.25em] text-gold/60">
                {story.subtitle}
              </p>
              <p className="font-display text-xl text-parchment">{story.title}</p>
            </div>
          </div>
        </div>

        {active ? (
          <div className="space-y-3 p-5 text-[12px] leading-7 text-parchment/70">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] tracking-[0.2em] text-gold/60">
                {active.title}
              </p>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="min-h-9 rounded-lg border border-white/10 px-3 text-[10px] text-parchment/55 transition hover:text-parchment"
              >
                ← 章节
              </button>
            </div>
            {active.paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            <div className="border-t border-white/5 pt-4">
              <button
                type="button"
                onClick={() => {
                  onCompleteChapter(active.id);
                  setActiveId(null);
                }}
                className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
              >
                {viewed.includes(active.id) ? "返回章节" : "读完了"}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5">
            <p className="text-[11px] leading-6 text-parchment/45">
              五段记录按顺序解锁。已读章节可以重读，首次读完五段后获得一次奖励。
            </p>
            <div className="mt-4 space-y-2">
              {story.chapters.map((chapter, index) => {
                const read = viewed.includes(chapter.id);
                const unlocked =
                  index === 0 || viewed.includes(story.chapters[index - 1].id);
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => setActiveId(chapter.id)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-3 text-left text-[12px] transition ${
                      unlocked
                        ? "border-white/10 bg-ink/40 text-parchment/75 hover:border-gold/30"
                        : "border-white/5 bg-ink/20 text-parchment/25"
                    }`}
                  >
                    <span>
                      <span className="mr-2 text-[10px] text-gold/60">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {chapter.title}
                    </span>
                    <span className="text-[10px] text-parchment/35">
                      {read ? "重读" : unlocked ? "阅读" : "未解锁"}
                    </span>
                  </button>
                );
              })}
            </div>

            {allViewed && (
              <div className="mt-4 rounded-xl border border-gold/20 bg-gold/5 p-3">
                <p className="text-[11px] text-parchment/60">
                  五段记录已读完。{rewardClaimed ? "奖励已领取。" : `首次读完奖励：${rewardParts.join(" · ")}`}
                </p>
                {!rewardClaimed && (
                  <button
                    type="button"
                    onClick={onClaimReward}
                    className="mt-2 min-h-10 w-full rounded-lg border border-gold/30 bg-gold/10 text-[12px] font-medium text-gold transition hover:bg-gold/20"
                  >
                    领取奖励
                  </button>
                )}
              </div>
            )}

            <div className="mt-4 border-t border-white/5 pt-4">
              <button
                type="button"
                autoFocus
                onClick={onClose}
                className="min-h-11 w-full rounded-xl border border-white/10 text-sm text-parchment/60 transition hover:text-parchment"
              >
                关闭
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
