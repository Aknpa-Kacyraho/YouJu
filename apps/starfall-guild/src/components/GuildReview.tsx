import { CHARACTERS, CHARACTER_STORIES, CHARACTER_STORY_ARCS } from "../game/content";
import { formatNumber } from "../game/economy";
import type { SaveState } from "../game/types";

export function GuildReview({
  save,
  onClose,
}: {
  save: SaveState;
  onClose: () => void;
}) {
  const girls = CHARACTERS.filter((character) => character.rarity !== "R");
  const ownedGirls = girls.filter(
    (character) => save.characters[character.id]?.owned,
  );
  const ownedMonsters = CHARACTERS.filter(
    (character) =>
      character.rarity === "R" && save.characters[character.id]?.owned,
  ).length;
  const totalAffection = girls.reduce(
    (sum, character) => sum + (save.characters[character.id]?.affection ?? 0),
    0,
  );
  const viewedStories = girls.filter((character) => {
    if (CHARACTER_STORY_ARCS[character.id]) {
      return (
        (save.characterStories?.[character.id]?.completedActs.length ?? 0) > 0
      );
    }
    return save.viewedStories?.includes(character.id);
  }).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="公会回顾"
    >
      <div className="gold-frame max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-panel p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] tracking-[0.35em] text-gold/55">
              公会回顾
            </p>
            <h2 className="mt-1 font-display text-2xl text-gold">
              走到这里，已经收集了很多
            </h2>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="min-h-9 rounded-lg px-2 text-xs text-parchment/50 hover:text-parchment"
          >
            关闭
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
          <div className="rounded-xl border border-gold/10 bg-ink/40 px-3 py-2">
            <p className="text-parchment/35">美少女</p>
            <p className="mt-0.5 text-gold">
              {ownedGirls.length}/{girls.length}
            </p>
          </div>
          <div className="rounded-xl border border-gold/10 bg-ink/40 px-3 py-2">
            <p className="text-parchment/35">魔兽</p>
            <p className="mt-0.5 text-gold">{ownedMonsters}/21</p>
          </div>
          <div className="rounded-xl border border-gold/10 bg-ink/40 px-3 py-2">
            <p className="text-parchment/35">角色剧情</p>
            <p className="mt-0.5 text-fuchsia-200">
              {viewedStories}/{girls.length}
            </p>
          </div>
          <div className="rounded-xl border border-gold/10 bg-ink/40 px-3 py-2">
            <p className="text-parchment/35">累计赚取</p>
            <p className="mt-0.5 text-moss">
              {formatNumber(save.stats.totalEarned)} 金币
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-parchment/40">
          <span className="rounded-full border border-gold/15 px-2.5 py-1">
            招募 {save.gacha.totalPulls} 次
          </span>
          <span className="rounded-full border border-gold/15 px-2.5 py-1">
            好感总计 {totalAffection}/600
          </span>
          <span className="rounded-full border border-gold/15 px-2.5 py-1">
            远征勋章 {save.expedition?.medals ?? 0}
          </span>
          <span className="rounded-full border border-gold/15 px-2.5 py-1">
            探索积分 {save.explorePoints ?? 0}
          </span>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {girls.map((character) => {
            const owned = save.characters[character.id]?.owned ?? false;
            const data = save.characters[character.id];
            const storyRead = save.viewedStories?.includes(character.id);
            return (
              <div
                key={character.id}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${
                  owned
                    ? "border-gold/15 bg-ink/40"
                    : "border-white/5 bg-ink/20"
                }`}
              >
                <img
                  src={character.art.avatar}
                  alt={character.name}
                  loading="lazy"
                  decoding="async"
                  className={`h-11 w-11 rounded-full border border-gold/20 object-cover ${
                    owned ? "" : "opacity-40 grayscale"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`truncate text-[12px] ${
                        owned ? "text-parchment/80" : "text-parchment/35"
                      }`}
                    >
                      {character.name}
                    </p>
                    <span className="text-[9px] text-gold/60">
                      {character.rarity}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[9px] text-parchment/35">
                    {owned
                      ? `好感 ${data?.affection ?? 0}/100 · ${"★".repeat(data?.stars ?? 0)}${"☆".repeat(3 - (data?.stars ?? 0))}`
                      : "尚未招募"}
                  </p>
                  {owned && CHARACTER_STORY_ARCS[character.id] && (
                    <p className="mt-0.5 text-[9px] text-fuchsia-200/55">
                      专属剧情{" "}
                      {save.characterStories?.[character.id]?.completedActs
                        .length ?? 0}
                      /{CHARACTER_STORY_ARCS[character.id].acts.length} 幕 ·
                      永久开放
                    </p>
                  )}
                  {owned &&
                    !CHARACTER_STORY_ARCS[character.id] &&
                    CHARACTER_STORIES[character.id] && (
                      <p
                        className={`mt-0.5 text-[9px] ${
                          storyRead ? "text-moss/60" : "text-parchment/25"
                        }`}
                      >
                        {storyRead
                          ? `已读「${CHARACTER_STORIES[character.id].title}」`
                          : `好感 60 解锁「${CHARACTER_STORIES[character.id].title}」`}
                      </p>
                    )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="mt-4 text-[10px] leading-5 text-parchment/35">
          这里只统计当前存档。换设备或清缓存前，记得在「存档」里导出备份。
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
        >
          继续经营
        </button>
      </div>
    </div>
  );
}
