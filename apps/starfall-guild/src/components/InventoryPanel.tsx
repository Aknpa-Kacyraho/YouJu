import {
  EXPEDITION_LOCATIONS,
  PAID_COLLECTIBLES,
  PAID_EXPEDITION,
  isPaidExpeditionOpen,
  paidCollectiblesForVersion,
} from "../game/content";
import type { SaveState } from "../game/types";

const FALLBACK_ICON = "/art/items/backpack.webp";

export function InventoryPanel({
  save,
  now,
}: {
  save: SaveState;
  now: number;
}) {
  const owned = new Set(save.paidExpedition?.collectibles ?? []);
  const tokens = save.paidExpedition?.tokens ?? 0;
  const medals = save.expedition?.medals ?? 0;
  const materials = save.expedition?.materials ?? {};
  const currentVersion = PAID_EXPEDITION.version;
  const currentCollectibles = paidCollectiblesForVersion(currentVersion);
  const historicalOwned = PAID_COLLECTIBLES.filter(
    (collectible) =>
      collectible.version !== currentVersion && owned.has(collectible.id),
  );
  const collectibles = [...currentCollectibles, ...historicalOwned];
  const materialDefs = [
    ...new Map(
      EXPEDITION_LOCATIONS.map((location) => [
        location.materialId,
        { id: location.materialId, name: location.materialName },
      ]),
    ).values(),
  ];
  const open = isPaidExpeditionOpen(now);
  const ownedCollectibles = collectibles.filter((entry) => owned.has(entry.id));
  const knownIds = new Set(PAID_COLLECTIBLES.map((entry) => entry.id));
  const unknownOwned = [...owned].filter((id) => !knownIds.has(id));

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-gold/15 bg-ink/40 p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl text-parchment">
              你拥有的东西
            </h2>
            <p className="mt-1 text-[11px] leading-5 text-parchment/40">
              收藏品、远征材料与活动凭证都从当前存档直接读取；不额外保存第二套资产。
            </p>
          </div>
          <p className="text-[10px] text-parchment/35">
            {currentVersion} 限定 · 已收集 {ownedCollectibles.length}/
            {collectibles.length}
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-violet-300/15 bg-ink/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[10px] tracking-[0.25em] text-violet-200/70">
              版本收藏品
            </p>
            <p className="mt-1 text-[10px] leading-4 text-parchment/35">
              {open
                ? "星海委托进行中；活动结束后收藏品仍会留在这里。"
                : "本期星海委托已结束；已获得的收藏品永久保留。"}
            </p>
          </div>
          <p className="text-[10px] text-parchment/35">
            {PAID_EXPEDITION.version} 限定
          </p>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {collectibles.map((collectible) => {
            const has = owned.has(collectible.id);
            return (
              <article
                key={collectible.id}
                className={`overflow-hidden rounded-xl border ${
                  has
                    ? "border-violet-300/25 bg-violet-300/5"
                    : "border-white/5 bg-ink/30"
                }`}
              >
                <div className="relative aspect-square overflow-hidden bg-ink/60">
                  <img
                    src={collectible.art}
                    alt={collectible.name}
                    loading="lazy"
                    decoding="async"
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = FALLBACK_ICON;
                    }}
                    className={`h-full w-full object-cover transition ${
                      has ? "" : "opacity-45 grayscale"
                    }`}
                  />
                  <span
                    className={`absolute left-2 top-2 rounded-full border px-2 py-0.5 text-[9px] backdrop-blur-sm ${
                      has
                        ? "border-violet-200/30 bg-ink/70 text-violet-100"
                        : "border-white/10 bg-ink/70 text-parchment/40"
                    }`}
                  >
                    {has ? "已拥有" : "未获得"}
                  </span>
                  <span className="absolute right-2 top-2 rounded-full border border-gold/20 bg-ink/70 px-2 py-0.5 text-[9px] text-gold/70">
                    {collectible.version} 限定
                  </span>
                </div>
                <div className="p-3">
                  <p className="font-display text-base text-parchment">
                    {collectible.name}
                  </p>
                  <p className="mt-1 text-[10px] leading-4 text-parchment/40">
                    {collectible.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        {unknownOwned.length > 0 && (
          <div className="mt-3 rounded-xl border border-white/8 bg-ink/30 p-3">
            <p className="text-[10px] tracking-[0.2em] text-parchment/45">
              旧版本收藏品
            </p>
            <p className="mt-1 text-[9px] leading-4 text-parchment/30">
              这些记录来自已下架或未知版本，存档中仍保留，不会自动删除。
            </p>
            <ul className="mt-2 space-y-1">
              {unknownOwned.map((id) => (
                <li
                  key={id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-ink/50 px-2.5 py-1.5 text-[10px] text-parchment/55"
                >
                  <span>旧版本收藏品</span>
                  <span className="font-mono text-[9px] text-parchment/30">
                    {id}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-gold/15 bg-ink/40 p-4">
        <p className="text-[10px] tracking-[0.25em] text-gold/55">
          材料与凭证
        </p>
        <div className="mt-3 divide-y divide-white/5">
          <div className="flex items-center justify-between gap-3 py-2 text-[11px]">
            <span className="text-parchment/60">星海徽记</span>
            <span className="font-display text-base text-violet-200">
              {tokens}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-2 text-[11px]">
            <span className="text-parchment/60">远征勋章</span>
            <span className="font-display text-base text-gold">
              {medals}
            </span>
          </div>
          {materialDefs.map((material) => (
            <div
              key={material.id}
              className="flex items-center justify-between gap-3 py-2 text-[11px]"
            >
              <span className="text-parchment/60">{material.name}</span>
              <span className="font-display text-base text-parchment/75">
                {materials[material.id] ?? 0}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[9px] leading-4 text-parchment/30">
          材料和凭证会随着远征、兑换消耗；收藏品不会。
        </p>
      </section>
    </div>
  );
}
