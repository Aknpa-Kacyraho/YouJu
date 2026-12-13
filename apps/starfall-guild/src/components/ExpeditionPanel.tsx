import { useState } from "react";
import {
  CHARACTERS,
  CHARACTER_BY_ID,
  EXPEDITION,
  EXPEDITION_LOCATIONS,
  FAMILY_LABEL,
  MONSTER_FAMILY,
  PAID_COLLECTIBLES,
  PAID_EXPEDITION,
  isPaidExpeditionOpen,
  paidCollectiblesForVersion,
} from "../game/content";
import {
  bestExpeditionTeam,
  expeditionFit,
  expeditionRewardPreview,
  EXPEDITION_SHOP,
  formatDuration,
  formatNumber,
} from "../game/economy";
import type { SaveState } from "../game/types";

export function ExpeditionPanel({
  save,
  now,
  onStart,
  onClaim,
  onExchange,
  onShopExchange,
  onGoGacha,
  onPaidStart,
  onPaidClaim,
  onPaidExchange,
}: {
  save: SaveState;
  now: number;
  onStart: (
    locationId: string,
    characterId: string,
    monsterIds: string[],
  ) => void;
  onClaim: () => void;
  onExchange: (kind: "contract" | "starlight") => void;
  onShopExchange: (kind: "gold" | "contract" | "starlight") => void;
  onGoGacha: () => void;
  onPaidStart: () => void;
  onPaidClaim: () => void;
  onPaidExchange: () => void;
}) {
  const girls = CHARACTERS.filter(
    (character) =>
      character.rarity !== "R" && save.characters[character.id]?.owned,
  );
  const monsters = CHARACTERS.filter(
    (character) =>
      character.rarity === "R" && save.characters[character.id]?.owned,
  );
  const [locationId, setLocationId] = useState(EXPEDITION_LOCATIONS[0].id);
  const [characterId, setCharacterId] = useState(
    () => girls[0]?.id ?? "",
  );
  const [monsterA, setMonsterA] = useState(() => monsters[0]?.id ?? "");
  const [monsterB, setMonsterB] = useState(() => monsters[1]?.id ?? "");

  const active = save.expedition?.active ?? null;
  const medals = save.expedition?.medals ?? 0;
  const materials = save.expedition?.materials ?? {};
  const fit =
    characterId && monsterA && monsterB
      ? expeditionFit(save, locationId, characterId, [
          monsterA,
          monsterB,
        ])
      : null;
  const preview = fit
    ? expeditionRewardPreview(
        save,
        locationId,
        characterId,
        [monsterA, monsterB],
        now,
      )
    : null;
  const bestTeam = bestExpeditionTeam(save, locationId);
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.id === locationId,
  )!;
  const activeLocation = active
    ? EXPEDITION_LOCATIONS.find((entry) => entry.id === active.locationId)
    : null;
  const remaining = active ? Math.max(0, active.endsAt - now) : 0;
  const canClaim = Boolean(active && now >= active.endsAt);
  const activeCharacter = active
    ? CHARACTER_BY_ID.get(active.characterId)
    : null;
  const activePreview = active
    ? expeditionRewardPreview(
        save,
        active.locationId,
        active.characterId,
        active.monsterIds,
        now,
      )
    : null;

  const paid = save.paidExpedition;
  const paidActive = paid?.active ?? null;
  const paidRemaining = paidActive ? Math.max(0, paidActive.endsAt - now) : 0;
  const paidCanClaim = Boolean(paidActive && now >= paidActive.endsAt);
  const paidTokens = paid?.tokens ?? 0;
  const paidCollectibles = paid?.collectibles ?? [];
  const paidOpen = isPaidExpeditionOpen(now);
  const paidVersionCollectibles = paidCollectiblesForVersion(
    PAID_EXPEDITION.version,
  );
  const nextCollectible = paidVersionCollectibles.find(
    (collectible) => !paidCollectibles.includes(collectible.id),
  );
  const paidRuns = paid?.totalRuns ?? 0;

  const gradeColor: Record<string, string> = {
    S: "text-gold",
    A: "text-fuchsia-200",
    B: "text-violet-200",
    C: "text-parchment/50",
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-gold/20 bg-ink/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] tracking-[0.3em] text-gold/50">
              公会远征
            </p>
            <h2 className="mt-1 font-display text-2xl text-parchment">
              边境远征队
            </h2>
            <p className="mt-1 max-w-xl text-[11px] text-parchment/45">
              1 名美少女 + 2 只魔兽，按岗位与家族适配度获得评级。远征不消耗金币，金币奖励每日上限为 2 小时基础收益。
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-parchment/35">远征勋章</p>
            <p className="font-display text-2xl text-gold">{medals}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[10px]">
          {EXPEDITION_LOCATIONS.map((entry) => (
            <span
              key={entry.id}
              className="rounded-full border border-moss/20 bg-moss/5 px-2.5 py-1 text-moss/80"
            >
              {entry.materialName} ×{materials[entry.materialId] ?? 0}
            </span>
          ))}
          <span className="rounded-full border border-fuchsia-300/20 bg-fuchsia-300/5 px-2.5 py-1 text-fuchsia-200/70">
            本周星砂契约 {save.expedition?.starlightThisWeek ?? 0}/
            {EXPEDITION.starlightWeeklyCap}
          </span>
        </div>
      </div>

      {monsters.length < 2 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/15 bg-ink/40 px-3 py-2">
          <p className="text-[10px] text-gold/70">
            当前魔兽不足 2 只。先到「招募」获得魔兽，再来远征。
          </p>
          <button
            type="button"
            onClick={onGoGacha}
            className="min-h-8 rounded-lg border border-gold/25 bg-gold/10 px-3 text-[10px] text-gold"
          >
            去招募 →
          </button>
        </div>
      )}

      {active && activeLocation ? (
        <div
          id="expedition-active"
          className="rounded-2xl border border-gold/25 bg-panel/60 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] tracking-[0.3em] text-gold/55">
                远征中 · {activeLocation.name}
              </p>
              <p className="mt-1 font-display text-xl text-parchment">
                {activeCharacter?.name ?? "队伍"}与
                {active.monsterIds
                  .map((id) => CHARACTER_BY_ID.get(id)?.name)
                  .filter(Boolean)
                  .join("、")}
              </p>
              <p className="mt-1 text-[11px] text-parchment/45">
                {canClaim
                  ? "远征已完成，可以领取奖励。"
                  : `距离归来 ${formatDuration(Math.ceil(remaining / 1000))}`}
              </p>
            </div>
            <button
              type="button"
              disabled={!canClaim}
              onClick={onClaim}
              className="min-h-11 rounded-xl border border-gold/30 bg-gold/10 px-5 text-xs font-medium text-gold transition enabled:hover:bg-gold/20 disabled:opacity-35"
            >
              {canClaim ? "领取远征奖励" : "远征中"}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-parchment/45">
            {active.monsterIds.map((id) => {
              const monster = CHARACTER_BY_ID.get(id);
              const family = MONSTER_FAMILY[id];
              return (
                <span
                  key={id}
                  className="rounded-full border border-gold/15 px-2 py-1"
                >
                  {monster?.name ?? id} · {family ? FAMILY_LABEL[family] : "?"}
                </span>
              );
            })}
          </div>
          {activePreview && (
            <p className="mt-2 text-[10px] text-parchment/45">
              预计收获：金币 +{formatNumber(activePreview.gold)} · 勋章 +
              {activePreview.medals} · {activePreview.materialName} ×
              {activePreview.materialAmount} · 探索积分 +
              {activePreview.explorePoints}
              {activePreview.starlight > 0
                ? ` · 星缘契约 +${activePreview.starlight}`
                : ""}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-gold/20 bg-panel/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] tracking-[0.3em] text-gold/55">
              选择远征地点
            </p>
            <button
              type="button"
              disabled={!bestTeam}
              onClick={() => {
                if (!bestTeam) return;
                setCharacterId(bestTeam.characterId);
                setMonsterA(bestTeam.monsterIds[0]);
                setMonsterB(bestTeam.monsterIds[1]);
              }}
              className="min-h-8 rounded-lg border border-moss/25 bg-moss/10 px-3 text-[10px] text-moss transition enabled:hover:bg-moss/15 disabled:opacity-35"
            >
              自动编队{bestTeam ? ` · ${bestTeam.fit.grade}` : ""} →
            </button>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {EXPEDITION_LOCATIONS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setLocationId(entry.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  locationId === entry.id
                    ? "border-gold/40 bg-gold/10"
                    : "border-gold/12 bg-ink/40 hover:border-gold/25"
                }`}
              >
                <p className="text-sm text-parchment">{entry.name}</p>
                <p className="mt-1 text-[10px] text-gold/60">
                  {entry.durationHours} 小时 · {entry.materialName}
                </p>
                <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-parchment/40">
                  {entry.description}
                </p>
                <p className="mt-1 text-[9px] text-moss/70">
                  偏好：
                  {entry.families.map((family) => FAMILY_LABEL[family]).join(" / ")}
                </p>
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-[10px] text-parchment/45">
              远征队长
              <select
                value={characterId}
                onChange={(event) => setCharacterId(event.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl border border-gold/15 bg-ink/70 px-2 text-xs text-parchment/80"
              >
                {girls.map((character) => (
                  <option key={character.id} value={character.id}>
                    {character.name} · {character.post.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[10px] text-parchment/45">
              魔兽 1
              <select
                value={monsterA}
                onChange={(event) => setMonsterA(event.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl border border-gold/15 bg-ink/70 px-2 text-xs text-parchment/80"
              >
                {monsters.map((monster) => (
                  <option key={monster.id} value={monster.id}>
                    {monster.name} ·{" "}
                    {MONSTER_FAMILY[monster.id]
                      ? FAMILY_LABEL[MONSTER_FAMILY[monster.id]]
                      : "?"}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[10px] text-parchment/45">
              魔兽 2
              <select
                value={monsterB}
                onChange={(event) => setMonsterB(event.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl border border-gold/15 bg-ink/70 px-2 text-xs text-parchment/80"
              >
                {monsters.map((monster) => (
                  <option key={monster.id} value={monster.id}>
                    {monster.name} ·{" "}
                    {MONSTER_FAMILY[monster.id]
                      ? FAMILY_LABEL[MONSTER_FAMILY[monster.id]]
                      : "?"}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink/50 px-3 py-2 text-[11px]">
            <div>
              {fit ? (
                <>
                  <span className="text-parchment/45">适配度 </span>
                  <span className="font-display text-lg text-parchment">
                    {fit.score}
                  </span>
                  <span className={`ml-2 ${gradeColor[fit.grade]}`}>
                    {fit.grade} · 奖励 ×{fit.multiplier.toFixed(2)}
                  </span>
                  <span className="ml-2 text-parchment/35">
                    {fit.roleMatched ? "岗位匹配" : "岗位不匹配"} · 家族匹配{" "}
                    {fit.familyMatches}/2
                    {fit.sameFamily ? " · 同家族" : ""}
                  </span>
                </>
              ) : (
                <span className="text-parchment/35">
                  选择 1 名队长和 2 只不同魔兽后显示适配度
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!fit}
              onClick={() => {
                if (!fit) return;
                onStart(locationId, characterId, [monsterA, monsterB]);
              }}
              className="min-h-10 rounded-xl border border-gold/30 bg-gold/10 px-4 text-xs text-gold transition enabled:hover:bg-gold/20 disabled:opacity-35"
            >
              出发 · {location.durationHours} 小时
            </button>
          </div>

          {preview && (
            <div className="mt-2 rounded-xl border border-gold/10 bg-ink/40 px-3 py-2 text-[10px]">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-parchment/55">
                <span>
                  预计金币{" "}
                  <b className="text-gold">+{formatNumber(preview.gold)}</b>
                </span>
                <span>
                  勋章 <b className="text-gold">+{preview.medals}</b>
                </span>
                <span>
                  {preview.materialName} ×{preview.materialAmount}
                </span>
                <span>
                  探索积分 <b className="text-violet-200">+{preview.explorePoints}</b>
                </span>
                {preview.starlight > 0 && (
                  <span>
                    星缘契约 <b className="text-fuchsia-200">+{preview.starlight}</b>
                  </span>
                )}
              </div>
              <p className="mt-1 text-[9px] text-parchment/30">
                金币按当前产出计算，受每日 2 小时基础收益上限影响；实际领取时以当前值为准。
              </p>
            </div>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-violet-300/20 bg-ink/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] tracking-[0.2em] text-violet-200/70">
              星海委托 · 付费远征
            </p>
            <p className="mt-1 max-w-xl text-[10px] leading-4 text-parchment/40">
              {PAID_EXPEDITION.version} 限定 · 截至{" "}
              {PAID_EXPEDITION.endsAt.slice(0, 10)}。金币开启，
              {PAID_EXPEDITION.durationHours} 小时后带回{" "}
              {PAID_EXPEDITION.tokensPerRun} 枚星海徽记；{" "}
              {PAID_EXPEDITION.exchangeCost} 枚兑换本期收藏品。收藏品无属性，只做纪念。
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-parchment/35">星海徽记</p>
            <p className="font-display text-2xl text-violet-200">{paidTokens}</p>
          </div>
        </div>

        {paidActive ? (
          <div className="mt-3 rounded-xl border border-violet-300/15 bg-ink/50 px-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-parchment/55">
                {paidCanClaim
                  ? "委托已完成，可以领取星海徽记。"
                  : `距离归来 ${formatDuration(Math.ceil(paidRemaining / 1000))}`}
              </p>
              <button
                type="button"
                disabled={!paidCanClaim}
                onClick={onPaidClaim}
                className="min-h-10 rounded-xl border border-violet-300/30 bg-violet-300/10 px-4 text-xs text-violet-100 transition enabled:hover:bg-violet-300/20 disabled:opacity-35"
              >
                {paidCanClaim
                  ? `领取 ${PAID_EXPEDITION.tokensPerRun} 枚星海徽记`
                  : "委托中"}
              </button>
            </div>
          </div>
        ) : paidOpen ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-300/15 bg-ink/50 px-3 py-3">
            <p className="text-[11px] text-parchment/55">
              支付 {formatNumber(PAID_EXPEDITION.costGold)} 金币 ·{" "}
              {PAID_EXPEDITION.durationHours} 小时 · +
              {PAID_EXPEDITION.tokensPerRun} 徽记
            </p>
            <button
              type="button"
              disabled={save.gold < PAID_EXPEDITION.costGold}
              onClick={onPaidStart}
              className="min-h-10 rounded-xl border border-violet-300/30 bg-violet-300/10 px-4 text-xs text-violet-100 transition enabled:hover:bg-violet-300/20 disabled:opacity-35"
            >
              开启星海委托
            </button>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-white/5 bg-ink/50 px-3 py-3">
            <p className="text-[11px] text-parchment/45">
              本期星海委托已结束。已拥有的收藏品仍保留在背包；不会再开启新的委托或兑换。
            </p>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] text-parchment/35">
            已收集{" "}
            {
              paidVersionCollectibles.filter((collectible) =>
                paidCollectibles.includes(collectible.id),
              ).length
            }
            /{paidVersionCollectibles.length} · 完成 {paidRuns} 次
          </p>
          <button
            type="button"
            disabled={
              !paidOpen ||
              paidTokens < PAID_EXPEDITION.exchangeCost ||
              !nextCollectible
            }
            onClick={onPaidExchange}
            className="min-h-10 rounded-xl border border-violet-300/25 bg-violet-300/5 px-4 text-xs text-violet-100/80 transition enabled:hover:bg-violet-300/15 disabled:opacity-35"
          >
            {!paidOpen
              ? "本期已结束"
              : nextCollectible
                ? `兑换 ${nextCollectible.name} · ${PAID_EXPEDITION.exchangeCost} 徽记`
                : "本期已收集"}
          </button>
        </div>

        {nextCollectible && (
          <p className="mt-2 text-[9px] leading-4 text-parchment/30">
            本期收藏品：{nextCollectible.name} —— {nextCollectible.description}
          </p>
        )}

        {paidCollectibles.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {PAID_COLLECTIBLES.filter((collectible) =>
              paidCollectibles.includes(collectible.id),
            ).map((collectible) => (
              <span
                key={collectible.id}
                className="rounded-full border border-violet-300/20 px-2.5 py-1 text-[10px] text-violet-100/70"
              >
                {collectible.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-gold/15 bg-ink/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] tracking-[0.2em] text-gold/60">
            勋章兑换
          </p>
          <p className="text-[10px] text-parchment/35">
            每周刷新，兑换不消耗金币
          </p>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onExchange("contract")}
            disabled={
              medals < EXPEDITION.exchangeContractCost ||
              (save.expedition?.exchangeContractThisWeek ?? 0) >=
                EXPEDITION.exchangeContractWeekly
            }
            className="flex min-h-12 items-center justify-between rounded-xl border border-moss/25 bg-moss/5 px-3 text-left text-[11px] text-parchment/70 transition enabled:hover:bg-moss/10 disabled:opacity-35"
          >
            <span>10 招募契约</span>
            <span className="text-moss">
              {EXPEDITION.exchangeContractCost} 勋章 · 本周{" "}
              {save.expedition?.exchangeContractThisWeek ?? 0}/
              {EXPEDITION.exchangeContractWeekly}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onExchange("starlight")}
            disabled={
              medals < EXPEDITION.exchangeStarlightCost ||
              (save.expedition?.exchangeStarlightThisWeek ?? 0) >=
                EXPEDITION.exchangeStarlightWeekly
            }
            className="flex min-h-12 items-center justify-between rounded-xl border border-fuchsia-300/25 bg-fuchsia-300/5 px-3 text-left text-[11px] text-parchment/70 transition enabled:hover:bg-fuchsia-300/10 disabled:opacity-35"
          >
            <span>10 星缘契约</span>
            <span className="text-fuchsia-200">
              {EXPEDITION.exchangeStarlightCost} 勋章 · 本周{" "}
              {save.expedition?.exchangeStarlightThisWeek ?? 0}/
              {EXPEDITION.exchangeStarlightWeekly}
            </span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-gold/15 bg-ink/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] tracking-[0.2em] text-gold/60">
            材料兑换
          </p>
          <p className="text-[10px] text-parchment/35">
            远征材料换少量资源，有每日/每周上限
          </p>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {(["gold", "contract", "starlight"] as const).map((kind) => {
            const def = EXPEDITION_SHOP[kind];
            const materialName =
              EXPEDITION_LOCATIONS.find(
                (entry) => entry.materialId === def.materialId,
              )?.materialName ?? def.materialId;
            const material =
              save.expedition?.materials[def.materialId] ?? 0;
            const used =
              kind === "gold"
                ? save.expedition?.shopGoldToday ?? 0
                : kind === "contract"
                  ? save.expedition?.shopContractThisWeek ?? 0
                  : save.expedition?.shopStarlightThisWeek ?? 0;
            const reward =
              kind === "gold"
                ? "5000 金币"
                : kind === "contract"
                  ? "5 招募契约"
                  : "5 星缘契约";
            return (
              <button
                key={kind}
                type="button"
                onClick={() => onShopExchange(kind)}
                disabled={material < def.materialAmount || used >= def.limit}
                className="rounded-xl border border-gold/15 bg-ink/50 p-3 text-left text-[11px] transition enabled:hover:border-gold/30 disabled:opacity-35"
              >
                <p className="text-parchment/75">{reward}</p>
                <p className="mt-1 text-[10px] text-parchment/40">
                  {def.materialAmount} {materialName}（持有 {material}）
                </p>
                <p className="mt-1 text-[9px] text-gold/50">
                  {kind === "gold" ? "每日" : "每周"} {used}/{def.limit}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

