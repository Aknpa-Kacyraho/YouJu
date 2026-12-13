import { useEffect, useMemo, useRef, useState } from "react";
import { AccountPanel } from "./components/AccountPanel";
import { BuildPanel } from "./components/BuildPanel";
import { fetchAccount, type AccountInfo } from "./game/account";
import {
  BuildApiError,
  claimBuildReward,
  contributeBuild,
  fetchBuildState,
  type BuildState,
} from "./game/build";
import {
  GameApiError,
  ackGameCleanup,
  enterGameSession,
  fetchGameState,
  gameAction,
  importGameSave,
  type GameActionData,
} from "./game/game-api";
import { CharacterCard } from "./components/CharacterCard";
import { DailyTasksPanel } from "./components/DailyTasksPanel";
import { ExpeditionPanel } from "./components/ExpeditionPanel";
import { GachaPanel } from "./components/GachaPanel";
import {
  CommandDock,
  type FeaturePanel,
} from "./components/CommandDock";
import { FeaturePanelHost } from "./components/FeaturePanelHost";
import { InventoryPanel } from "./components/InventoryPanel";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import { MonsterCard } from "./components/MonsterCard";
import { GuildReview } from "./components/GuildReview";
import { CharacterStoryModal } from "./components/CharacterStoryModal";
import { MovieOverlay } from "./components/MovieOverlay";
import { RARITY_STYLE } from "./components/rarity";
import {
  BANNERS,
  BANNER_BY_ID,
  bannerIsEnded,
  CHARACTERS,
  CHARACTER_BY_ID,
  CHARACTER_DIALOGUE,
  CHARACTER_STORIES,
  CHARACTER_STORY_ARCS,
  type DialogueEvent,
  EXPEDITION_LOCATIONS,
  GACHA,
  ITEMS,
  MONSTER_MILESTONES,
  PAID_COLLECTIBLES,
  PERSONAL_WEEKLY_TIERS,
  TYPE_LABEL,
  WEEKLY_GOAL_TIERS,
  type BannerId,
  type CharacterDef,
  type ItemDef,
  type Mood,
  type Rarity,
  type VoiceEvent,
} from "./game/content";
import {
  AFFECTION_REWARDS,
  addAffection,
  affectionLevel,
  affectionRewardReady,
  CLICK_COOLDOWN_MS,
  activeCharacterDef,
  bannerCurrency,
  bannerPity,
  buyItem,
  canBuy,
  canEvolveMonster,
  canUpgrade,
  claimAffectionReward,
  claimDailyTask,
  claimExpedition,
  claimMonsterMilestone as claimMonsterMilestoneSave,
  claimPaidExpedition,
  clickReward,
  createNewSave,
  completeCharacterStoryAct,
  dailyBonus,
  ensureBannerSave,
  ensureDailyTasks,
  ensureExpeditionSave,
  equipCharacter,
  evolveMonster,
  exchangeExpedition,
  exchangeExpeditionShop,
  exchangePaidCollectible,
  facilityRatePerHour,
  formatDuration,
  formatNumber,
  formatPercent,
  globalBonusRate,
  itemLevel,
  itemOwned,
  markDailyTask,
  monsterEvolutionCost,
  monsterEvolutionStage,
  offlineCapSeconds,
  offlineEfficiency,
  postBonusFor,
  pull,
  ratePerSecond,
  settleOffline,
  starUp,
  startExpedition,
  startPaidExpedition,
  tick,
  totalRatePerHour,
  upgradeCost,
  upgradeItem,
  type ExpeditionReward,
} from "./game/economy";
import {
  backupSave,
  clearSave,
  exportSaveCode,
  importSaveCode,
  listSaveBackups,
  loadSave,
  loadSaveBackup,
  maybeDailyBackup,
  persistSave,
} from "./game/save";
import { sfx } from "./game/sound";
import { clearCloudSyncKey } from "./game/cloud-save";
import { getPlayerId, setPlayerId } from "./game/leaderboard";
import type { ItemType, OfflineReport, PullResult, SaveState } from "./game/types";

type Tab = "guild" | "gacha" | "characters" | "expedition";
type Filter = "all" | ItemType;

interface ExpeditionReport {
  locationName: string;
  durationHours: number;
  character: CharacterDef | null;
  monsters: CharacterDef[];
  reward: ExpeditionReward;
  quote: string;
}

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "facility", label: "公会设施" },
  { id: "tool", label: "冒险道具" },
  { id: "relic", label: "公会遗物" },
];

const RESOURCE_HELP = [
  {
    name: "金币",
    tag: "经营",
    desc: "购买设施/道具/遗物，升级设施。",
    source: "设施产出、离线收益、远征、材料兑换。",
  },
  {
    name: "招募契约",
    tag: "常驻",
    desc: "常驻池单抽/十连，不用于限定池。",
    source: "新手 100、每日登录 +3、每日委托、图鉴奖励、勋章兑换。",
  },
  {
    name: "星缘契约",
    tag: "限定",
    desc: "限定池专用；活动结束后保留，下次活动仍可使用。",
    source: "新手 320、远征浮空群岛、周目标奖励、勋章/材料兑换。",
  },
  {
    name: "远征勋章",
    tag: "远征",
    desc: "兑换招募/星缘契约；每周刷新兑换上限。",
    source: "远征评级奖励。",
  },
  {
    name: "远征材料",
    tag: "养成",
    desc: "魔兽进化、材料兑换。",
    source: "不同远征地点给不同材料。",
  },
  {
    name: "角色信物",
    tag: "升星",
    desc: "重复角色转化；集齐后升星，提升岗位与全局加成。",
    source: "重复抽到同一角色。",
  },
] as const;

const BACKUP_REASON_LABEL: Record<string, string> = {
  autosave: "自动备份",
  import: "导入前",
  reset: "重置前",
  "before-restore": "恢复前",
  cloud: "云端下载前",
};



function dialogueFor(
  save: SaveState,
  offline: OfflineReport | null,
  character: CharacterDef | null,
  mood: Mood,
): string {
  const lines = character ? CHARACTER_DIALOGUE[character.id] : undefined;
  const seed = Math.abs(
    save.stats.totalClicks +
      save.gacha.totalPulls +
      (save.explorePoints ?? 0) +
      (offline ? 3 : 0) +
      (mood === "happy" ? 5 : mood === "troubled" ? 7 : 0),
  );
  const pick = (event: DialogueEvent) => {
    const pool = lines?.[event];
    if (!pool || pool.length === 0) return null;
    return pool[seed % pool.length];
  };

  if (offline && offline.gain > 0) {
    return (
      pick("offline") ??
      "你不在的时候，我把能接的委托都整理了一遍。公会还开着，放心吧。"
    );
  }
  if (Object.keys(save.items).length === 0) {
    return (
      pick("newPlayer") ??
      "欢迎回来，团长。公会……还活着，只是有点旧。我们先从接待大厅开始吧。"
    );
  }
  if (mood === "troubled") {
    return pick("troubled") ?? "别急，先看看还差什么。";
  }
  if (mood === "happy" || mood === "surprised") {
    return pick("happy") ?? "今天也一起把公会撑起来吧。";
  }
  if (save.contracts >= GACHA.tenCost) {
    return pick("pullReady") ?? "契约够十连了。要不要看看今天会遇见谁？";
  }
  if (save.gold < 500 && ratePerSecond(save) < 1) {
    return pick("lowGold") ?? "前期先别急着抽卡。把设施升起来，金币才会来得快。";
  }
  return pick("idle") ?? "今天也一起把公会撑起来吧。冒险者们都在看着我们呢。";
}

function CharacterStage({
  save,
  offline,
  mood,
  nextAction,
  onNavigate,
  clickAction,
}: {
  save: SaveState;
  offline: OfflineReport | null;
  mood: Mood;
  nextAction: { label: string; tab: Tab } | null;
  onNavigate: (tab: Tab, label: string) => void;
  clickAction: { label: string; ready: boolean; onClick: () => void };
}) {
  const active = activeCharacterDef(save);
  const defaultCharacter = CHARACTER_BY_ID.get("lysia");
  const character = active ?? defaultCharacter ?? null;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const candidate =
    character?.art.expressions?.[mood] ?? character?.art.stage ?? null;
  const src =
    candidate && failedSrc === candidate ? character?.art.stage ?? null : candidate;
  const global = globalBonusRate(save);
  const post = character ? character.post : null;

  return (
    <section className="gold-frame relative overflow-hidden rounded-3xl bg-panel/70">
      {character && src && (
        <img
          key={src}
          src={src}
          alt={`${character.name}，${character.title}`}
          className="stage-mood absolute inset-0 h-full w-full object-cover object-[50%_0%]"
          onError={() => setFailedSrc(candidate)}
        />
      )}
      {!src && (
        <div className="absolute inset-0 bg-gradient-to-b from-[#2c2318] via-[#1b1510] to-ink" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/10 to-transparent" />
      <div className="relative z-10 flex min-h-[500px] flex-col justify-end p-5 sm:min-h-[470px]">
        <div className="flex items-end justify-between gap-3">
          <div className="rounded-xl bg-ink/50 px-2.5 py-1 backdrop-blur-sm">
            <p className="font-display text-3xl text-gold drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {character?.name ?? "公会"}
            </p>
            <p className="mt-0.5 text-[10px] tracking-[0.25em] text-parchment/70 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
              {character ? `${character.race} · ${post?.name ?? character.title}` : "等待新的伙伴"}
            </p>
          </div>
          {character && (
            <span
              className={`rounded-full border px-2.5 py-1 text-[9px] tracking-[0.2em] ${RARITY_STYLE[character.rarity]}`}
            >
              {character.rarity}
            </span>
          )}
        </div>

        <div className="mt-3 rounded-2xl border border-gold/20 bg-ink/75 p-4 backdrop-blur-sm">
          <p className="text-sm leading-6 text-parchment/85">
            「{dialogueFor(save, offline, character, mood)}」
          </p>
        </div>

        <button
          type="button"
          disabled={!clickAction.ready}
          onClick={clickAction.onClick}
          className="mt-2 min-h-11 w-full rounded-xl border border-gold/35 bg-gold/15 text-xs font-medium text-gold backdrop-blur-sm transition enabled:hover:bg-gold/25 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {clickAction.label}
        </button>

        {nextAction && (
          <button
            type="button"
            onClick={() => onNavigate(nextAction.tab, nextAction.label)}
            className="mt-2 min-h-10 w-full rounded-xl border border-gold/30 bg-ink/75 text-[11px] font-medium text-gold backdrop-blur-sm transition hover:bg-gold/15"
          >
            {nextAction.label} →
          </button>
        )}

        <div className="mt-3 flex items-center justify-around gap-2 rounded-xl bg-ink/55 px-3 py-2 text-center backdrop-blur-sm">
          <div>
            <p className="text-[9px] text-parchment/45">设施</p>
            <p className="font-display text-sm text-gold">
              {Object.keys(save.items).filter((id) => {
                const item = ITEMS.find((entry) => entry.id === id);
                return item?.type === "facility";
              }).length}
            </p>
          </div>
          <div>
            <p className="text-[9px] text-parchment/45">全局加成</p>
            <p className="font-display text-sm text-moss">{formatPercent(global)}</p>
          </div>
          <div>
            <p className="text-[9px] text-parchment/45">离线上限</p>
            <p className="font-display text-sm text-parchment/80">
              {Math.round(offlineCapSeconds(save) / 3600)}h
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function ItemCard({
  item,
  save,
  onBuy,
  onUpgrade,
}: {
  item: ItemDef;
  save: SaveState;
  onBuy: (itemId: string) => void;
  onUpgrade: (itemId: string) => void;
}) {
  const owned = itemOwned(save, item.id);
  const level = itemLevel(save, item.id);
  const unlocked = save.stats.totalEarned >= item.unlockAt;
  const maxed = owned && (item.maxLevel ?? 0) <= level;
  const canPurchase = canBuy(save, item.id);
  const canLevel = canUpgrade(save, item.id);
  const cost = owned ? upgradeCost(save, item.id, level) : item.price;
  const rate =
    item.type === "facility" && owned
      ? facilityRatePerHour(item.id, level)
      : 0;
  const postBonus = postBonusFor(save, item.id);

  return (
    <article
      className={`flex flex-col rounded-2xl border p-4 transition ${
        owned
          ? "border-gold/25 bg-panel-2/80"
          : unlocked
            ? "border-gold/12 bg-panel/60"
            : "border-white/5 bg-ink/40 opacity-60"
      }`}
    >
      <div className="flex items-start gap-3">
        <img
          src={`/art/items/${item.id}.webp`}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-12 shrink-0 rounded-xl border border-gold/10 bg-ink/50 object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
        <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-display text-base text-parchment">
              {item.name}
            </p>
            <p className="mt-0.5 text-[10px] tracking-widest text-gold/45">
              {TYPE_LABEL[item.type]}
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-gold/20 px-2 py-0.5 text-[10px] text-gold/70">
            {owned ? (item.type === "facility" ? `Lv.${level}` : "已购置") : unlocked ? "未购置" : "未解锁"}
          </span>
        </div>
      </div>

      <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-[11px] leading-5 text-parchment/45">
        {item.description}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-1 text-[11px]">
        <span className="text-moss">
          {rate > 0
            ? `${formatNumber(rate)} / 小时`
            : item.effectLabel}
        </span>
        {postBonus > 0 && (
          <span className="rounded-full border border-moss/25 px-2 py-0.5 text-[9px] text-moss/80">
            岗位 +{formatPercent(postBonus)}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-xs text-gold/70">
          {maxed
            ? "已满级"
            : unlocked
              ? `${formatNumber(cost)} 金币`
              : `累计 ${formatNumber(item.unlockAt)} 解锁`}
        </span>
        {unlocked && !maxed && (
          <button
            type="button"
            disabled={owned ? !canLevel : !canPurchase}
            onClick={() => (owned ? onUpgrade(item.id) : onBuy(item.id))}
            className="min-h-11 rounded-xl border border-gold/30 bg-gold/10 px-4 text-xs font-medium text-gold transition enabled:hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-35"
          >
            {owned ? "强化" : "购置"}
          </button>
        )}
      </div>
    </article>
  );
}

export default function App() {
  const [save, setSave] = useState<SaveState>(createNewSave);
  const [ready, setReady] = useState(false);
  const [offlineReport, setOfflineReport] = useState<OfflineReport | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("guild");
  const [activeFeature, setActiveFeature] = useState<FeaturePanel | null>(null);
  const [pendingFacilityScroll, setPendingFacilityScroll] = useState(false);
  const [bannerId, setBannerId] = useState<BannerId>("standard");
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);
  const [characterFilter, setCharacterFilter] = useState<
    "girls" | "monsters" | "all"
  >("girls");
  const [filter, setFilter] = useState<Filter>("all");
  const [showSave, setShowSave] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [buildState, setBuildState] = useState<BuildState | null>(null);
  const [buildBusy, setBuildBusy] = useState(false);
  const [buildError, setBuildError] = useState(false);
  const [accountLoggedIn, setAccountLoggedIn] = useState(false);
  const [expeditionReport, setExpeditionReport] =
    useState<ExpeditionReport | null>(null);
  const [importText, setImportText] = useState("");
  const [pullResults, setPullResults] = useState<PullResult[] | null>(null);
  const [urMovie, setUrMovie] = useState<{
    movie: string;
    name: string;
    title: string;
    rarity: Rarity;
  } | null>(null);
  const [urVideoOpen, setUrVideoOpen] = useState(false);
  const [summoning, setSummoning] = useState(false);
  const [pendingResults, setPendingResults] = useState<PullResult[] | null>(null);
  const [selectedCharacter, setSelectedCharacter] =
    useState<CharacterDef | null>(null);
  const [storyCharacter, setStoryCharacter] = useState<CharacterDef | null>(
    null,
  );
  const [storyArcCharacter, setStoryArcCharacter] =
    useState<CharacterDef | null>(null);
  const [storyArcPreview, setStoryArcPreview] = useState(false);
  const [mood, setMood] = useState<Mood>("normal");
  const [soundOff, setSoundOff] = useState(sfx.isMuted());
  const [now, setNow] = useState(Date.now());
  const saveRef = useRef(save);
  const accountRef = useRef<AccountInfo | null>(null);
  const summonTimer = useRef<number | null>(null);
  const pullLock = useRef(false);
  const moodTimer = useRef<number | null>(null);
  const dialogTriggerRef = useRef<HTMLElement | null>(null);
  const dialogWasOpenRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastVoiceRef = useRef(0);
  const clickLock = useRef(false);

  function reactMood(next: Mood) {
    setMood(next);
    if (moodTimer.current) window.clearTimeout(moodTimer.current);
    moodTimer.current = window.setTimeout(() => setMood("normal"), 4200);
  }

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    if (!pendingFacilityScroll) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById("facilities-panel");
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      target?.focus({ preventScroll: true });
      setPendingFacilityScroll(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingFacilityScroll, tab]);

  useEffect(() => {
    return () => {
      if (moodTimer.current) window.clearTimeout(moodTimer.current);
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (expeditionReport) {
        setExpeditionReport(null);
        return;
      }
      if (showReview) {
        setShowReview(false);
        return;
      }
      if (showSave) {
        setShowSave(false);
        return;
      }
      if (showHelp) {
        setShowHelp(false);
        return;
      }
      if (storyArcCharacter) {
        setStoryArcCharacter(null);
        setStoryArcPreview(false);
        return;
      }
      if (storyCharacter) {
        setStoryCharacter(null);
        return;
      }
      if (selectedCharacter) {
        setSelectedCharacter(null);
        return;
      }
      if (pullResults) {
        setPullResults(null);
        return;
      }
      if (offlineReport) {
        setOfflineReport(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    expeditionReport,
    showSave,
    showHelp,
    showReview,
    storyArcCharacter,
    storyCharacter,
    selectedCharacter,
    pullResults,
    offlineReport,
  ]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const dialogs = [
        ...document.querySelectorAll<HTMLElement>('[role="dialog"]'),
      ].filter((dialog) => dialog.offsetParent !== null);
      const dialog = dialogs[dialogs.length - 1];
      if (!dialog) return;
      const focusables = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter(
        (element) =>
          !element.hasAttribute("disabled") && element.offsetParent !== null,
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const open = Boolean(document.querySelector('[role="dialog"]'));
    if (open && !dialogWasOpenRef.current) {
      dialogTriggerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialogWasOpenRef.current = true;
      return;
    }
    if (!open && dialogWasOpenRef.current) {
      dialogWasOpenRef.current = false;
      const trigger = dialogTriggerRef.current;
      dialogTriggerRef.current = null;
      if (trigger?.isConnected) {
        window.requestAnimationFrame(() => trigger.focus());
      }
    }
  });

  useEffect(() => {
    const loaded = loadSave();
    const profileId = loaded.profileId ?? getPlayerId();
    const withProfile = loaded.profileId ? loaded : { ...loaded, profileId };
    setPlayerId(profileId);
    const { save: settled, report } = settleOffline(withProfile, Date.now());
    const daily = dailyBonus(settled, Date.now());
    const withTasks = ensureExpeditionSave(
      ensureBannerSave(ensureDailyTasks(daily.save, Date.now())),
    );
    persistSave(withTasks);
    maybeDailyBackup(withTasks);
    saveRef.current = withTasks;
    setSave(withTasks);
    if (report.effectiveSeconds >= 60 && report.gain > 0.5) {
      setOfflineReport(report);
      reactMood("happy");
    }
    if (daily.claimed) {
      setToast(`每日补给 +${daily.contracts} 契约 · +${formatNumber(daily.gold)} 金币`);
    }
    setReady(true);
    void refreshBuildState();

    void (async () => {
      const info = await fetchAccount();
      accountRef.current = info;
      setAccountLoggedIn(Boolean(info.loggedIn));
      if (!info.loggedIn) return;
      try {
        let data: { state?: SaveState; cleanupRequired?: boolean };
        try {
          data = await fetchGameState();
        } catch (error) {
          if (error instanceof GameApiError && error.status === 404) {
            data = await importGameSave(loaded);
          } else {
            throw error;
          }
        }
        if (data.state) {
          saveRef.current = data.state;
          setSave(data.state);
          void refreshBuildState();
          try {
            const settled = await enterGameSession();
            saveRef.current = settled.state;
            setSave(settled.state);
            if (
              settled.report &&
              settled.report.effectiveSeconds >= 60 &&
              settled.report.gain > 0.5
            ) {
              setOfflineReport(settled.report);
            }
          } catch {
            // 结算失败时保留导入/读取到的权威 state。
          }
          clearSave();
          clearCloudSyncKey();
          if (data.cleanupRequired) {
            try {
              await ackGameCleanup();
            } catch {
              // 下次登录继续清理
            }
          }
          const currentState = saveRef.current;
          const today = new Date().toISOString().slice(0, 10);
          const last = currentState.lastDailyAt
            ? new Date(currentState.lastDailyAt).toISOString().slice(0, 10)
            : "";
          if (today !== last) {
            try {
              const daily = await gameAction("daily.claim");
              saveRef.current = daily.state;
              setSave(daily.state);
              const payload = daily.result as {
                gold?: number;
                contracts?: number;
              } | null;
              notify(
                `每日补给 +${payload?.contracts ?? 0} 契约 · +${formatNumber(payload?.gold ?? 0)} 金币`,
              );
            } catch {
              // 已领取或暂不可用，静默
            }
          }
        }
      } catch (error) {
        notify(
          error instanceof GameApiError
            ? error.message
            : "账号存档加载失败，请稍后重试",
        );
      }
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => {
      setSave((prev) =>
        ensureExpeditionSave(
          ensureDailyTasks(tick(prev, Date.now()), Date.now()),
        ),
      );
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => {
      if (!accountRef.current?.loggedIn) persistSave(saveRef.current);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => {
      if (
        !accountRef.current?.loggedIn ||
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void enterGameSession()
        .then((data) => {
          if (data.state) {
            saveRef.current = data.state;
            setSave(data.state);
          }
        })
        .catch(() => {
          // 心跳失败不打断游玩；下一次动作会重新结算。
        });
    }, 90_000);
    return () => window.clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshBuildState();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === "hidden") {
        if (!accountRef.current?.loggedIn) persistSave(saveRef.current);
        return;
      }
      if (accountRef.current?.loggedIn) {
        void enterGameSession()
          .then((data) => {
            if (data.state) {
              saveRef.current = data.state;
              setSave(data.state);
            }
            if (
              data.report &&
              data.report.effectiveSeconds >= 60 &&
              data.report.gain > 0.5
            ) {
              setOfflineReport(data.report);
            }
          })
          .catch(() => {
            // 恢复可见时结算失败，下一次动作会重试。
          });
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    return () => {
      if (summonTimer.current) {
        window.clearTimeout(summonTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!urVideoOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setUrVideoOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [urVideoOpen]);

  const apply = (next: SaveState | null) => {
    if (!next) return;
    saveRef.current = next;
    setSave(next);
    if (!accountRef.current?.loggedIn) persistSave(next);
  };

  const commitSave = (next: SaveState): boolean => {
    if (!accountRef.current?.loggedIn && !persistSave(next)) return false;
    saveRef.current = next;
    setSave(next);
    return true;
  };

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(
      () => setToast((current) => (current === message ? null : current)),
      2400,
    );
  };

  async function refreshBuildState() {
    try {
      setBuildState(await fetchBuildState());
      setBuildError(false);
    } catch {
      // 建造进度读取失败不打断主流程；下一次轮询重试。
      setBuildError(true);
    }
  }

  async function handleBuildContribute(points: number) {
    if (!accountRef.current?.loggedIn) {
      setShowSave(true);
      return;
    }
    if (buildBusy) return;
    setBuildBusy(true);
    try {
      const data = await contributeBuild(points);
      if (data.state) {
        saveRef.current = data.state;
        setSave(data.state);
      }
      const accepted = data.result?.acceptedPoints ?? points;
      sfx.reveal();
      notify(`星桥建设 · 已捐献 ${accepted} 点`);
      await refreshBuildState();
    } catch (error) {
      reactMood("troubled");
      notify(
        error instanceof BuildApiError ? error.message : "捐献失败，请稍后重试",
      );
    } finally {
      setBuildBusy(false);
    }
  }

  async function handleBuildClaim(tierId: string) {
    if (!accountRef.current?.loggedIn) {
      setShowSave(true);
      return;
    }
    if (buildBusy) return;
    setBuildBusy(true);
    try {
      await claimBuildReward(tierId);
      sfx.reveal();
      notify("建设纪念已领取");
      await refreshBuildState();
    } catch (error) {
      reactMood("troubled");
      notify(
        error instanceof BuildApiError ? error.message : "领取失败，请稍后重试",
      );
    } finally {
      setBuildBusy(false);
    }
  }

  async function dispatchAction(
    type: string,
    payload: Record<string, unknown> = {},
    expectedRevision?: number,
  ): Promise<GameActionData | null> {    if (!accountRef.current?.loggedIn) return null;
    try {
      const data = await gameAction(type, payload, expectedRevision);
      if (data.state) {
        saveRef.current = data.state;
        setSave(data.state);
      }
      if (
        data.report &&
        data.report.effectiveSeconds >= 120 &&
        data.report.gain > 0.5
      ) {
        setOfflineReport(data.report);
      }
      return data;
    } catch (error) {
      if (error instanceof GameApiError) {
        if (error.status === 426 || error.code === "CLIENT_UPGRADE_REQUIRED") {
          if (window.confirm("客户端版本过旧，请刷新页面。现在刷新？")) {
            window.location.reload();
          }
          return null;
        }
        if (error.code === "STATE_CONFLICT" || error.status === 409) {
          try {
            const latest = await fetchGameState();
            saveRef.current = latest.state;
            setSave(latest.state);
          } catch {
            // 下次动作前会重新读取
          }
        }
        notify(error.message);
      } else {
        notify("操作失败，请稍后重试");
      }
      return null;
    }
  }

  const current = () => {
    const next = tick(saveRef.current, Date.now());
    saveRef.current = next;
    return next;
  };

  function playVoice(characterId: string, event: VoiceEvent) {
    if (soundOff) return;
    const character = CHARACTER_BY_ID.get(characterId);
    if (
      !character ||
      character.rarity !== "UR"
    ) {
      return;
    }
    const src = character?.voice?.[event];
    if (!src) return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    const audio = new Audio(src);
    audioRef.current = audio;
    void audio.play().catch(() => {
      // 自动播放被拦截时静默失败
    });
  }

  function playClickVoice() {
    const now = Date.now();
    if (now - lastVoiceRef.current < 4000) return;
    lastVoiceRef.current = now;
    const activeId = saveRef.current.activeCharacter;
    if (activeId) playVoice(activeId, "click_01");
  }

  function revealResults(results: PullResult[], playRecruit = true) {
    const rank: Record<Rarity, number> = { UR: 0, SSR: 1, SR: 2, R: 3 };
    const sorted = [...results].sort((a, b) => {
      if (a.kind !== "character") return 1;
      if (b.kind !== "character") return -1;
      return rank[a.rarity] - rank[b.rarity];
    });
    setPullResults(sorted);
    if (!playRecruit) return;
    const newCharacter =
      results.find(
        (result) =>
          result.kind === "character" &&
          result.isNew &&
          result.rarity === "UR",
      ) ??
      results.find(
        (result) =>
          result.kind === "character" &&
          result.isNew &&
          result.rarity === "SSR",
      ) ??
      results.find((result) => result.kind === "character" && result.isNew);
    if (newCharacter && newCharacter.kind === "character") {
      playVoice(newCharacter.characterId, "recruit");
    }
  }

  const rate = ratePerSecond(save);
  const cap = offlineCapSeconds(save);
  const clickCooldown = Math.max(0, save.lastClickAt + CLICK_COOLDOWN_MS - now);
  const clickReady = clickCooldown <= 0;
  const activeCharacter = activeCharacterDef(save);

  const visibleItems = useMemo(() => {
    const list =
      filter === "all" ? ITEMS : ITEMS.filter((item) => item.type === filter);
    return [...list].sort((a, b) => {
      const aOwned = itemOwned(save, a.id) ? 1 : 0;
      const bOwned = itemOwned(save, b.id) ? 1 : 0;
      if (aOwned !== bOwned) return bOwned - aOwned;
      return a.price - b.price;
    });
  }, [filter, save]);

  const visibleCharacters = useMemo(() => {
    const rank: Record<Rarity, number> = { UR: 0, SSR: 1, SR: 2, R: 3 };
    return CHARACTERS.filter((character) =>
      characterFilter === "all"
        ? true
        : characterFilter === "monsters"
          ? character.rarity === "R"
          : character.rarity !== "R",
    )
      .slice()
      .sort((a, b) => rank[a.rarity] - rank[b.rarity]);
  }, [characterFilter]);

  const monsterTotal = CHARACTERS.filter(
    (character) => character.rarity === "R",
  ).length;
  const monsterOwnedCount = CHARACTERS.filter(
    (character) =>
      character.rarity === "R" && save.characters[character.id]?.owned,
  ).length;

  async function handleBuy(itemId: string) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("item.buy", { itemId });
      if (!data) return;
      reactMood("happy");
      sfx.buy();
      playClickVoice();
      const item = ITEMS.find((entry) => entry.id === itemId);
      notify(`购置了「${item?.name ?? itemId}」`);
      return;
    }
    const next = buyItem(current(), itemId);
    if (!next) return;
    apply(markDailyTask(addAffection(next), "buy"));
    reactMood("happy");
    sfx.buy();
    playClickVoice();
    const item = ITEMS.find((entry) => entry.id === itemId);
    notify(`购置了「${item?.name ?? itemId}」`);
  }

  async function handleUpgrade(itemId: string) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("item.upgrade", { itemId });
      if (!data) return;
      reactMood("happy");
      sfx.upgrade();
      playClickVoice();
      const item = ITEMS.find((entry) => entry.id === itemId);
      const level = data.state.items[itemId] ?? 0;
      notify(`「${item?.name ?? itemId}」强化至 Lv.${level}`);
      return;
    }
    const base = current();
    const next = upgradeItem(base, itemId);
    if (!next) return;
    apply(markDailyTask(addAffection(next), "upgrade"));
    reactMood("happy");
    sfx.upgrade();
    playClickVoice();
    const item = ITEMS.find((entry) => entry.id === itemId);
    notify(`「${item?.name ?? itemId}」强化至 Lv.${itemLevel(next, itemId)}`);
  }

  async function handleClick() {
    if (clickLock.current) return;
    clickLock.current = true;
    try {
      if (accountRef.current?.loggedIn) {
        const data = await dispatchAction("click.batch", { count: 1 });
        if (!data) return;
        const gain = (data.result as { gain?: number } | null)?.gain ?? 0;
        reactMood("happy");
        sfx.click();
        playClickVoice();
        notify(`整理委托 +${formatNumber(gain)} 金币`);
        return;
      }
      const result = clickReward(current());
      if (!result) return;
      apply(markDailyTask(addAffection(result.save), "click"));
      reactMood("happy");
      sfx.click();
      playClickVoice();
      notify(`整理委托 +${formatNumber(result.gain)} 金币`);
    } finally {
      clickLock.current = false;
    }
  }

  async function handlePull(count: 1 | 10) {
    if (pullLock.current) return;
    const banner = BANNER_BY_ID.get(bannerId);
    if (banner && bannerIsEnded(banner, Date.now())) {
      notify("本期活动已结束，星缘契约会保留");
      return;
    }
    pullLock.current = true;
    let results: PullResult[] = [];
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("gacha.pull", { bannerId, count });
      if (!data) {
        pullLock.current = false;
        return;
      }
      results =
        (data.result as { results?: PullResult[] } | null)?.results ?? [];
      if (results.length === 0) {
        pullLock.current = false;
        return;
      }
    } else {
      const outcome = pull(current(), count, bannerId);
      if (!outcome.ok) {
        pullLock.current = false;
        reactMood("troubled");
        sfx.error();
        notify(outcome.error);
        return;
      }
      apply(markDailyTask(addAffection(outcome.save), "pull"));
      results = results;
    }
    reactMood(
      results.some(
        (result) => result.kind === "character" && result.isNew,
      )
        ? "surprised"
        : "happy",
    );
    setTab("gacha");
    sfx.pull();
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduceMotion) {
      sfx.reveal();
      revealResults(results);
      pullLock.current = false;
      return;
    }
    setPendingResults(results);
    setSummoning(true);
    if (summonTimer.current) {
      window.clearTimeout(summonTimer.current);
    }
    const rarityOrder: Record<Rarity, number> = {
      UR: 3,
      SSR: 2,
      SR: 1,
      R: 0,
    };
    const topRarity = results.reduce<Rarity>((best, result) => {
      if (result.kind !== "character") return best;
      return rarityOrder[result.rarity] > rarityOrder[best]
        ? result.rarity
        : best;
    }, "R");
    const summonMs =
      topRarity === "UR"
        ? 2400
        : topRarity === "SSR"
          ? 3000
          : topRarity === "SR"
            ? 2000
            : 1400;
    summonTimer.current = window.setTimeout(
      () => {
        summonTimer.current = null;
        setSummoning(false);
        sfx.reveal();
        const urResult = results.find(
          (result) => result.kind === "character" && result.rarity === "UR",
        );
        const movieResult =
          (urResult &&
            urResult.kind === "character" &&
            urResult.isNew &&
            CHARACTER_BY_ID.get(urResult.characterId)?.art.recruitMovie
            ? urResult
            : null) ??
          results.find(
            (result) =>
              result.kind === "character" &&
              result.isNew &&
              CHARACTER_BY_ID.get(result.characterId)?.art.recruitMovie,
          );
        if (movieResult && movieResult.kind === "character") {
          const character = CHARACTER_BY_ID.get(movieResult.characterId);
          if (character?.art.recruitMovie) {
            playVoice(movieResult.characterId, "recruit");
            setUrMovie({
              movie: character.art.recruitMovie,
              name: character.name,
              title: character.title,
              rarity: character.rarity,
            });
            return;
          }
        }
        revealResults(results);
        setPendingResults(null);
        pullLock.current = false;
      },
      summonMs,
    );
  }

  function skipSummon() {
    if (summonTimer.current) {
      window.clearTimeout(summonTimer.current);
      summonTimer.current = null;
    }
    setSummoning(false);
    if (pendingResults) {
      revealResults(pendingResults);
      setPendingResults(null);
    }
    pullLock.current = false;
  }

  function finishUrMovie() {
    setUrMovie(null);
    if (pendingResults) {
      revealResults(pendingResults, false);
      setPendingResults(null);
    }
    pullLock.current = false;
  }

  async function handleEquip(characterId: string) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("character.equip", { characterId });
      if (!data) return;
      reactMood("happy");
      const character = CHARACTER_BY_ID.get(characterId);
      notify(`「${character?.name ?? characterId}」已安排岗位`);
      return;
    }
    const next = equipCharacter(current(), characterId);
    if (!next) return;
    apply(markDailyTask(next, "equip"));
    reactMood("happy");
    const character = CHARACTER_BY_ID.get(characterId);
    notify(`「${character?.name ?? characterId}」已安排岗位`);
  }

  async function handleStarUp(characterId: string) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("character.starUp", { characterId });
      if (!data) return;
      reactMood("happy");
      const character = CHARACTER_BY_ID.get(characterId);
      notify(`「${character?.name ?? characterId}」升星成功`);
      return;
    }
    const next = starUp(current(), characterId);
    if (!next) return;
    apply(next);
    reactMood("happy");
    const character = CHARACTER_BY_ID.get(characterId);
    notify(`「${character?.name ?? characterId}」升星成功`);
  }

  function handleCopy() {
    const code = exportSaveCode(save);
    if (!navigator.clipboard) {
      notify("请手动选择存档码复制");
      return;
    }
    void navigator.clipboard
      .writeText(code)
      .then(() => notify("存档码已复制"))
      .catch(() => notify("复制失败，请手动选择"));
  }

  function handleImport() {
    if (accountRef.current?.loggedIn) {
      notify("账号模式下存档由服务器管理，不能导入本地存档码");
      return;
    }
    const imported = importSaveCode(importText);
    if (!imported) {
      notify("存档码无效或已损坏");
      return;
    }
    const importedGirls = Object.keys(imported.characters).filter(
      (id) =>
        imported.characters[id]?.owned &&
        CHARACTER_BY_ID.get(id)?.rarity !== "R",
    ).length;
    const importedMonsters = Object.keys(imported.characters).filter(
      (id) =>
        imported.characters[id]?.owned &&
        CHARACTER_BY_ID.get(id)?.rarity === "R",
    ).length;
    if (
      !window.confirm(
        `即将导入另一份存档：\n金币 ${formatNumber(imported.gold)} · 契约 ${imported.contracts} · 美少女 ${importedGirls}/6 · 魔兽 ${importedMonsters}/21\n\n当前进度会先自动备份，排行榜身份将随存档切换。\n确定继续？`,
      )
    ) {
      return;
    }
    if (!backupSave(current(), "import")) {
      notify("导入前的本地备份失败，已取消导入");
      return;
    }
    const { save: settled } = settleOffline(
      ensureExpeditionSave(ensureBannerSave(imported)),
      Date.now(),
    );
    const profileId = settled.profileId ?? getPlayerId();
    const withProfile = settled.profileId ? settled : { ...settled, profileId };
    if (!commitSave(withProfile)) {
      notify("写入本地存档失败，已取消导入");
      return;
    }
    setPlayerId(profileId);
    setImportText("");
    setShowSave(false);
    setOfflineReport(null);
    setPullResults(null);
    notify("存档已导入");
  }

  function handleRestoreBackup(index: number) {
    if (accountRef.current?.loggedIn) {
      notify("账号模式下存档由服务器管理，不能恢复本地备份");
      return;
    }
    const backup = loadSaveBackup(index);
    if (!backup) {
      notify("备份不可用");
      return;
    }
    if (
      !window.confirm(
        "恢复这个备份会覆盖当前进度；当前进度会先写入备份列表。\n排行榜身份也会随备份切换。\n\n确定恢复？",
      )
    ) {
      return;
    }
    if (!backupSave(current(), "before-restore")) {
      notify("恢复前的本地备份失败，已取消恢复");
      return;
    }
    const restored = ensureExpeditionSave(ensureBannerSave(backup));
    const profileId = restored.profileId ?? getPlayerId();
    const withProfile = restored.profileId
      ? restored
      : { ...restored, profileId };
    if (!commitSave(withProfile)) {
      notify("写入本地存档失败，已取消恢复");
      return;
    }
    setPlayerId(profileId);
    setShowSave(false);
    setOfflineReport(null);
    setPullResults(null);
    notify("已恢复备份存档");
  }

  function handleReset() {
    if (accountRef.current?.loggedIn) {
      notify("账号模式下存档由服务器管理，不能在本机重置");
      return;
    }
    if (
      !window.confirm(
        "重置会清除当前设备上的公会进度，并切换到新的排行榜身份。\n建议先导出存档。\n\n确定重置吗？",
      )
    ) {
      return;
    }
    if (!backupSave(current(), "reset")) {
      notify("重置前的本地备份失败，已取消重置");
      return;
    }
    const fresh = createNewSave();
    if (!commitSave(fresh)) {
      notify("写入新存档失败，已取消重置");
      return;
    }
    setPlayerId(fresh.profileId ?? getPlayerId());
    setTab("guild");
    setShowSave(false);
    setOfflineReport(null);
    setPullResults(null);
    notify("公会已重置");
  }

  const totalFacilities = Object.keys(save.items).filter((id) => {
    const item = ITEMS.find((entry) => entry.id === id);
    return item?.type === "facility";
  }).length;

  const onboardingTasks = [
    { label: "购置第一件公会设施", done: totalFacilities > 0 },
    { label: "整理一次委托", done: save.stats.totalClicks > 0 },
    { label: "招募一次", done: save.gacha.totalPulls > 0 },
    {
      label: "强化一次设施",
      done: Object.values(save.items).some((level) => level >= 1),
    },
    {
      label: "派遣并领取第一次远征",
      done: (save.expedition?.medals ?? 0) > 0,
    },
  ];
  const onboardingDone = onboardingTasks.every((task) => task.done);
  const onboardingCount = onboardingTasks.filter((task) => task.done).length;
  const pullHasUR =
    pullResults?.some(
      (result) => result.kind === "character" && result.rarity === "UR",
    ) ?? false;
  const pullHasSSR =
    pullResults?.some(
      (result) => result.kind === "character" && result.rarity === "SSR",
    ) ?? false;
  const summonHasUR =
    pendingResults?.some(
      (result) => result.kind === "character" && result.rarity === "UR",
    ) ?? false;
  const summonHasSSR =
    pendingResults?.some(
      (result) => result.kind === "character" && result.rarity === "SSR",
    ) ?? false;
  const pullCounts: Record<Rarity, number> = { UR: 0, SSR: 0, SR: 0, R: 0 };
  if (pullResults) {
    for (const result of pullResults) {
      if (result.kind === "character") pullCounts[result.rarity] += 1;
    }
  }
  const pullNewCount =
    pullResults?.filter(
      (result) => result.kind === "character" && result.isNew,
    ).length ?? 0;
  const pullDuplicateCount =
    pullResults?.filter(
      (result) => result.kind === "character" && !result.isNew,
    ).length ?? 0;
  const pullShardTotal =
    pullResults?.reduce(
      (sum, result) =>
        sum +
        (result.kind === "shards"
          ? result.amount
          : !result.isNew
            ? result.shards
            : 0),
      0,
    ) ?? 0;
  const pullPity = bannerPity(save, bannerId);
  const storyArcForBanner = CHARACTER_STORY_ARCS.hoshiori ?? null;
  const limitedUrBanner = BANNER_BY_ID.get("limited-ur") ?? null;
  const pullUntilSSR = Math.max(0, GACHA.ssrHardPity - pullPity.ssrPity);
  const pullUntilUR = Math.max(0, GACHA.urHardPity - pullPity.urPity);
  const resultBanner = BANNER_BY_ID.get(bannerId) ?? BANNERS[0];
  const resultWallet = bannerCurrency(save, resultBanner);
  const lastPullWasTen = pullResults?.length === 10;
  const nextPullCount = lastPullWasTen ? 10 : 1;
  const nextPullCost = lastPullWasTen
    ? resultBanner.costTen
    : resultBanner.costSingle;
  const singleResult =
    pullResults &&
    pullResults.length === 1 &&
    pullResults[0].kind === "character"
      ? pullResults[0]
      : null;
  const singleCharacter = singleResult
    ? CHARACTER_BY_ID.get(singleResult.characterId)
    : null;

  const dailyClaimable =
    save.dailyTasks?.tasks.some(
      (task) => task.progress >= task.target && !task.claimed,
    ) ?? false;
  const monsterClaimable = MONSTER_MILESTONES.some(
    (milestone) =>
      monsterOwnedCount >= milestone.count &&
      !(save.claimedMonsterMilestones?.includes(milestone.count) ?? false),
  );
  const expeditionReady = Boolean(
    save.expedition?.active && now >= save.expedition.active.endsAt,
  );
  const clickGain = Math.max(5, rate * 600);
  const saveBackups = showSave ? listSaveBackups() : [];
  const selectedOwned = selectedCharacter
    ? Boolean(save.characters[selectedCharacter.id]?.owned)
    : false;
  const selectedMovie =
    selectedOwned && selectedCharacter
      ? selectedCharacter.art.recruitMovie ??
        selectedCharacter.art.characterMovie ??
        null
      : null;
  const nextAction: { label: string; tab: Tab } | null =
    onboardingDone && !save.onboardingRewarded
      ? { label: "领取新手奖励", tab: "guild" }
      : dailyClaimable
        ? { label: "领取每日委托奖励", tab: "guild" }
        : expeditionReady
          ? { label: "远征奖励可领取", tab: "expedition" }
          : monsterClaimable
            ? { label: "领取图鉴奖励", tab: "characters" }
            : null;

  function handleStageNavigate(nextTab: Tab, label: string) {
    setTab(nextTab);
    if (label.includes("图鉴")) setCharacterFilter("monsters");
    if (label.includes("每日")) {
      setActiveFeature("daily");
      return;
    }
    const anchor = label.includes("新手")
      ? "onboarding-panel"
      : label.includes("每日")
        ? "daily-tasks-panel"
        : label.includes("图鉴")
          ? "monster-milestones"
          : label.includes("远征")
            ? "expedition-active"
            : null;
    if (!anchor) return;
    window.setTimeout(() => {
      document.getElementById(anchor)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 120);
  }

  function onboardingAction(label: string) {
    if (label.includes("每日")) {
      setActiveFeature("daily");
      return;
    }
    if (label.includes("整理")) {
      if (!clickReady) {
        notify("整理委托还在冷却，稍等一下");
        return;
      }
      handleClick();
      return;
    }
    if (label.includes("招募")) {
      setTab("gacha");
      return;
    }
    if (label.includes("远征")) {
      setTab("expedition");
      return;
    }
    document.getElementById("facilities-panel")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  async function handleClaimWeeklyGoal(tierId: string) {
    const personal = PERSONAL_WEEKLY_TIERS.some(
      (entry) => entry.id === tierId,
    );
    const tier = (personal ? PERSONAL_WEEKLY_TIERS : WEEKLY_GOAL_TIERS).find(
      (entry) => entry.id === tierId,
    );
    if (!tier) return;
    if (!accountRef.current?.loggedIn) {
      notify("登录游局账号后才能领取周目标奖励");
      return;
    }
    const data = await dispatchAction("weekly.claim", {
      tierId,
      kind: personal ? "personal" : "weekly",
    });
    if (!data) return;
    sfx.reveal();
    notify(
      `「${tier.label}」奖励：+${tier.gold} 金币 · +${tier.contracts} 契约 · +${tier.starlight} 星缘`,
    );
  }

  async function handleRenamePlayer(name: string): Promise<boolean> {
    if (!accountRef.current?.loggedIn) return false;
    const data = await dispatchAction("profile.rename", { name });
    if (!data) return false;
    setLeaderboardVersion((version) => version + 1);
    notify("昵称已更新，榜单将同步显示");
    return true;
  }

  function handleDailyTaskAction(id: string) {
    if (id === "click" && !clickReady) {
      notify("整理委托还在冷却，稍等一下");
      return;
    }
    setActiveFeature(null);
    if (id === "click") {
      handleClick();
      return;
    }
    if (id === "pull") {
      setTab("gacha");
      return;
    }
    if (id === "equip") {
      setTab("characters");
      return;
    }
    setTab("guild");
    setPendingFacilityScroll(true);
  }

  async function handleClaimDailyTask(id: string) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("dailyTask.claim", { taskId: id });
      if (!data) return;
      sfx.reveal();
      notify("每日委托奖励已领取");
      return;
    }
    const next = claimDailyTask(current(), id);
    if (!next) return;
    apply(next);
    sfx.reveal();
    notify("每日委托奖励已领取");
  }

  async function handleEvolveMonster(monsterId: string) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("monster.evolve", {
        characterId: monsterId,
      });
      if (!data) {
        reactMood("troubled");
        return;
      }
      reactMood("happy");
      sfx.reveal();
      notify("魔兽进化成功");
      return;
    }
    const next = evolveMonster(current(), monsterId);
    if (!next) {
      reactMood("troubled");
      sfx.error();
      notify("进化条件不足");
      return;
    }
    apply(next);
    reactMood("happy");
    sfx.reveal();
    notify("魔兽进化成功");
  }

  function handleOpenStory(character: CharacterDef) {
    setStoryCharacter(character);
    if (accountRef.current?.loggedIn) {
      if (!saveRef.current.viewedStories?.includes(character.id)) {
        void dispatchAction("character_story.view", {
          characterId: character.id,
        });
      }
      return;
    }
    const currentSave = current();
    if (!currentSave.viewedStories?.includes(character.id)) {
      apply({
        ...currentSave,
        viewedStories: [...(currentSave.viewedStories ?? []), character.id],
      });
    }
  }

  function handleOpenStoryArc(character: CharacterDef, preview = false) {
    setStoryArcCharacter(character);
    setStoryArcPreview(preview);
  }

  async function handleCompleteStoryAct(
    actId: string,
    choices: Record<string, string>,
  ) {
    const characterId = storyArcCharacter?.id;
    if (!characterId) return null;
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("characterStory.completeAct", {
        characterId,
        actId,
        choices,
      });
      const result = data?.result as
        | {
            reward?: { gold: number; starlight: number };
            alreadyCompleted?: boolean;
          }
        | null
        | undefined;
      if (!data || !result?.reward) return null;
      return {
        reward: result.reward,
        alreadyCompleted: Boolean(result.alreadyCompleted),
      };
    }
    const result = completeCharacterStoryAct(
      saveRef.current,
      characterId,
      actId,
      choices,
    );
    if (!result.ok) {
      notify(result.error);
      return null;
    }
    apply(result.save);
    return {
      reward: result.reward,
      alreadyCompleted: result.alreadyCompleted,
    };
  }

  async function handleClaimAffection(characterId: string) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("affection.claim", { characterId });
      if (!data) return;
      sfx.reveal();
      notify("好感度奖励已领取");
      return;
    }
    const next = claimAffectionReward(current(), characterId);
    if (!next) return;
    apply(next);
    sfx.reveal();
    notify("好感度奖励已领取");
  }

  async function handleStartExpedition(
    locationId: string,
    characterId: string,
    monsterIds: string[],
  ) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("expedition.start", {
        locationId,
        characterId,
        monsterIds,
      });
      if (!data) {
        reactMood("troubled");
        return;
      }
      reactMood("happy");
      notify("远征队已出发");
      return;
    }
    const result = startExpedition(
      current(),
      locationId,
      characterId,
      monsterIds,
    );
    if (!result.ok) {
      reactMood("troubled");
      sfx.error();
      notify(result.error);
      return;
    }
    apply(result.save);
    reactMood("happy");
    notify("远征队已出发");
  }

  async function handleClaimExpedition() {
    const before = current();
    const active = before.expedition?.active;
    const location = active
      ? EXPEDITION_LOCATIONS.find((entry) => entry.id === active.locationId)
      : null;
    const captain = active ? CHARACTER_BY_ID.get(active.characterId) : null;
    const monsters = active
      ? active.monsterIds
          .map((id) => CHARACTER_BY_ID.get(id))
          .filter((entry): entry is CharacterDef => Boolean(entry))
      : [];

    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("expedition.claim");
      if (!data) return;
      const reward = (data.result as { reward?: ExpeditionReward } | null)
        ?.reward;
      if (!reward) return;
      reactMood("happy");
      sfx.reveal();
      if (location && captain) {
        const happyLines = CHARACTER_DIALOGUE[captain.id]?.happy;
        const quote =
          happyLines?.[reward.medals % happyLines.length] ??
          "大家辛苦了，先清点收获吧。";
        setExpeditionReport({
          locationName: location.name,
          durationHours: location.durationHours,
          character: captain,
          monsters,
          reward,
          quote,
        });
      } else {
        notify(
          `远征归来：+${formatNumber(reward.gold)} 金币 · +${reward.medals} 勋章 · ${reward.materialName} ×${reward.materialAmount} · +${reward.explorePoints} 探索积分`,
        );
      }
      window.dispatchEvent(new Event("starfall:leaderboard-refresh"));
      return;
    }

    const result = claimExpedition(before);
    if (!result) return;
    apply(result.save);
    reactMood("happy");
    sfx.reveal();

    if (location && captain) {
      const happyLines = CHARACTER_DIALOGUE[captain.id]?.happy;
      const quote =
        happyLines?.[result.reward.medals % happyLines.length] ??
        "大家辛苦了，先清点收获吧。";
      setExpeditionReport({
        locationName: location.name,
        durationHours: location.durationHours,
        character: captain,
        monsters,
        reward: result.reward,
        quote,
      });
    } else {
      notify(
        `远征归来：+${formatNumber(result.reward.gold)} 金币 · +${result.reward.medals} 勋章 · ${result.reward.materialName} ×${result.reward.materialAmount} · +${result.reward.explorePoints} 探索积分`,
      );
    }
  }

  async function handleExchangeExpedition(kind: "contract" | "starlight") {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("expedition.exchange", { kind });
      if (!data) {
        reactMood("troubled");
        return;
      }
      sfx.reveal();
      notify(kind === "contract" ? "兑换 10 招募契约" : "兑换 10 星缘契约");
      return;
    }
    const result = exchangeExpedition(current(), kind);
    if (!result.ok) {
      reactMood("troubled");
      sfx.error();
      notify(result.error);
      return;
    }
    apply(result.save);
    sfx.reveal();
    notify(kind === "contract" ? "兑换 10 招募契约" : "兑换 10 星缘契约");
  }

  async function handleExchangeShop(kind: "gold" | "contract" | "starlight") {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("shop.exchange", { kind });
      if (!data) {
        reactMood("troubled");
        return;
      }
      sfx.reveal();
      notify(
        kind === "gold"
          ? "兑换 5000 金币"
          : kind === "contract"
            ? "兑换 5 招募契约"
            : "兑换 5 星缘契约",
      );
      return;
    }
    const result = exchangeExpeditionShop(current(), kind);
    if (!result.ok) {
      reactMood("troubled");
      sfx.error();
      notify(result.error);
      return;
    }
    apply(result.save);
    sfx.reveal();
    notify(
      kind === "gold"
        ? "兑换 5000 金币"
        : kind === "contract"
          ? "兑换 5 招募契约"
          : "兑换 5 星缘契约",
    );
  }

  async function handlePaidStart() {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("paidExpedition.start");
      if (!data) {
        reactMood("troubled");
        return;
      }
      sfx.reveal();
      notify("星海委托已开启");
      return;
    }
    const result = startPaidExpedition(current());
    if (!result.ok) {
      reactMood("troubled");
      sfx.error();
      notify(result.error);
      return;
    }
    apply(result.save);
    sfx.reveal();
    notify("星海委托已开启");
  }

  async function handlePaidClaim() {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("paidExpedition.claim");
      if (!data) {
        reactMood("troubled");
        return;
      }
      const tokens = (data.result as { tokens?: number } | null)?.tokens ?? 0;
      const earlyId = (
        data.result as { earlyCollectibleId?: string | null } | null
      )?.earlyCollectibleId;
      const early = earlyId
        ? PAID_COLLECTIBLES.find((entry) => entry.id === earlyId)
        : null;
      sfx.reveal();
      notify(
        early
          ? `星海委托归来 · +${tokens} 徽记 · 意外收藏 ${early.name}`
          : `星海委托归来 · +${tokens} 星海徽记`,
      );
      return;
    }
    const result = claimPaidExpedition(current());
    if (!result.ok) {
      reactMood("troubled");
      sfx.error();
      notify(result.error);
      return;
    }
    apply(result.save);
    sfx.reveal();
    const early = result.earlyCollectibleId
      ? PAID_COLLECTIBLES.find(
          (entry) => entry.id === result.earlyCollectibleId,
        )
      : null;
    notify(
      early
        ? `星海委托归来 · +${result.tokens} 徽记 · 意外收藏 ${early.name}`
        : `星海委托归来 · +${result.tokens} 星海徽记`,
    );
  }

  async function handlePaidExchange() {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("paidExpedition.exchange");
      if (!data) {
        reactMood("troubled");
        return;
      }
      const collectibleId = (data.result as { collectibleId?: string } | null)
        ?.collectibleId;
      const collectible = PAID_COLLECTIBLES.find(
        (entry) => entry.id === collectibleId,
      );
      sfx.reveal();
      notify(collectible ? `收藏品已入库 · ${collectible.name}` : "收藏品已入库");
      return;
    }
    const result = exchangePaidCollectible(current());
    if (!result.ok) {
      reactMood("troubled");
      sfx.error();
      notify(result.error);
      return;
    }
    apply(result.save);
    sfx.reveal();
    const collectible = PAID_COLLECTIBLES.find(
      (entry) => entry.id === result.collectibleId,
    );
    notify(collectible ? `收藏品已入库 · ${collectible.name}` : "收藏品已入库");
  }

  async function handleClaimOnboarding() {    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("onboarding.claim");
      if (!data) return;
      sfx.reveal();
      notify("新手目标完成 · +20 契约 +500 金币");
      return;
    }
    const base = current();
    if (!onboardingDone || base.onboardingRewarded) return;
    apply({
      ...base,
      gold: base.gold + 500,
      contracts: base.contracts + 20,
      onboardingRewarded: true,
      stats: {
        ...base.stats,
        totalEarned: base.stats.totalEarned + 500,
      },
    });
    sfx.reveal();
    notify("新手目标完成 · +20 契约 +500 金币");
  }

  async function claimMonsterMilestone(milestone: {
    count: number;
    gold: number;
    contracts: number;
  }) {
    if (accountRef.current?.loggedIn) {
      const data = await dispatchAction("monster.milestone", {
        threshold: milestone.count,
      });
      if (!data) return;
      sfx.reveal();
      notify(
        `魔兽图鉴奖励：+${milestone.gold} 金币 +${milestone.contracts} 契约`,
      );
      return;
    }
    const next = claimMonsterMilestoneSave(current(), milestone);
    if (!next) return;
    apply(next);
    sfx.reveal();
    notify(
      `魔兽图鉴奖励：+${milestone.gold} 金币 +${milestone.contracts} 契约`,
    );
  }

  return (
    <div className="relative min-h-dvh px-4 py-5 sm:px-6 lg:px-10">
      <div className="pointer-events-none fixed inset-0 -z-10">
        <img
          src="/art/backgrounds/guild-hall.webp"
          alt=""
          className="h-full w-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/70 via-ink/85 to-ink" />
      </div>
      <main
        className="mx-auto max-w-6xl"
        inert={activeFeature ? true : undefined}
        aria-hidden={activeFeature ? true : undefined}
      >
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] tracking-[0.35em] text-gold/55">
              星渡公会 · STARFALL GUILD
            </p>
            <h1 className="mt-1 font-display text-2xl text-parchment sm:text-4xl">
              异世界边境 · 冒险者公会经营记
            </h1>
            <p className="mt-1 text-xs text-parchment/40">
              挂机赚金币，招募美少女，把破旧公会经营成大陆第一。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="gold-frame min-w-[120px] rounded-2xl bg-panel/80 px-4 py-2 text-right">
              <p className="text-[10px] tracking-widest text-gold/55">金币</p>
              <p className="font-display text-2xl text-gold">
                {formatNumber(save.gold)}
              </p>
              <p className="text-[10px] text-moss">
                +{formatNumber(totalRatePerHour(save))} / 小时
              </p>
            </div>
            <div className="gold-frame min-w-[100px] rounded-2xl bg-panel/80 px-4 py-2 text-right">
              <p className="text-[10px] tracking-widest text-gold/55">契约</p>
              <p className="font-display text-2xl text-violet-200">
                {save.contracts}
              </p>
              <p className="text-[10px] text-parchment/35">每日 +3</p>
            </div>
            <div className="gold-frame min-w-[100px] rounded-2xl bg-panel/80 px-4 py-2 text-right">
              <p className="text-[10px] tracking-widest text-gold/55">星缘</p>
              <p className="font-display text-2xl text-sky-200">
                {save.starlightContracts ?? 0}
              </p>
              <p className="text-[10px] text-parchment/35">限定 UR 池</p>
            </div>
            <button
              type="button"
              onClick={() => setSoundOff(sfx.toggleMute())}
              className="gold-frame min-h-11 rounded-2xl bg-panel/70 px-3 text-xs text-gold/70 transition hover:bg-panel-2"
            >
              {soundOff ? "静音" : "音效"}
            </button>
            <button
              type="button"
              onClick={() => setShowSave(true)}
              className="gold-frame min-h-11 rounded-2xl bg-panel/70 px-4 text-xs text-gold/80 transition hover:bg-panel-2"
            >
              存档
            </button>
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              aria-label="资源与规则说明"
              className="gold-frame min-h-11 rounded-2xl bg-panel/70 px-3 text-xs text-gold/70 transition hover:bg-panel-2"
            >
              帮助
            </button>
          </div>
        </header>

        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,340px)_1fr]">
          <div className={tab === "guild" ? "" : "hidden lg:block"}>
            <CharacterStage
              save={save}
              offline={offlineReport}
              mood={mood}
              nextAction={nextAction}
              onNavigate={handleStageNavigate}
              clickAction={{
                ready: clickReady,
                label: clickReady
                  ? `整理委托 +${formatNumber(clickGain)}`
                  : `整理中 ${Math.ceil(clickCooldown / 1000)}s`,
                onClick: handleClick,
              }}
            />
            <CommandDock onOpen={setActiveFeature} active={activeFeature} />
          </div>

          <section className="gold-frame panel-grain rounded-3xl bg-panel/70 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["guild", "公会"],
                    ["gacha", "招募"],
                    ["characters", "角色"],
                    ["expedition", "远征"],
                  ] as Array<[Tab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`min-h-10 rounded-full px-4 text-xs transition ${
                      tab === id
                        ? "bg-gold/15 text-gold"
                        : "text-parchment/45 hover:text-parchment/70"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {tab !== "guild" && (
                <div className="mt-2 w-full lg:hidden">
                  <CommandDock
                    compact
                    onOpen={setActiveFeature}
                    active={activeFeature}
                  />
                </div>
              )}
              {tab === "guild" && (
                <div className="flex flex-wrap gap-1.5">
                  {FILTERS.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setFilter(entry.id)}
                      className={`min-h-9 rounded-full px-3 text-[11px] transition ${
                        filter === entry.id
                          ? "bg-gold/15 text-gold"
                          : "text-parchment/45 hover:text-parchment/70"
                      }`}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {tab === "guild" && (
              <>
                {limitedUrBanner && !bannerIsEnded(limitedUrBanner, now) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBannerId("limited-ur");
                      setTab("gacha");
                    }}
                    className="mt-4 flex w-full items-center justify-between gap-3 rounded-2xl border border-fuchsia-300/25 bg-gradient-to-r from-fuchsia-300/10 via-ink/40 to-transparent px-4 py-2.5 text-left transition hover:border-fuchsia-300/45"
                  >
                    <span>
                      <span className="text-[10px] tracking-[0.25em] text-fuchsia-100/70">
                        限定活动 · 星海邂逅
                      </span>
                      <span className="mt-0.5 block font-display text-base text-parchment">
                        星织 · 首位限定 UR 登场
                      </span>
                      <span className="mt-0.5 block text-[10px] text-parchment/45">
                        专属招募演出 · 五幕专属剧情 · 抽到后永久重看
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full border border-gold/25 bg-ink/50 px-2.5 py-1 text-[10px] text-gold">
                      查看活动 →
                    </span>
                  </button>
                )}
                {!save.onboardingRewarded && (
                  <div
                    id="onboarding-panel"
                    className="mt-4 rounded-2xl border border-gold/15 bg-ink/40 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] tracking-[0.2em] text-gold/60">
                        新人手册
                      </p>
                      <p className="text-[10px] text-parchment/35">
                        {onboardingCount}/{onboardingTasks.length}
                      </p>
                    </div>
                    <p className="mt-1 text-[10px] leading-5 text-parchment/40">
                      先完成这 5 件事，把「经营 → 招募 → 远征」的循环跑起来。
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {onboardingTasks.map((task) => (
                        <div
                          key={task.label}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                            task.done
                              ? "border-moss/20 bg-moss/5"
                              : "border-gold/10 bg-ink/30"
                          }`}
                        >
                          <p
                            className={`min-w-0 flex-1 text-[10px] ${
                              task.done ? "text-moss/70" : "text-parchment/60"
                            }`}
                          >
                            {task.done ? "✓" : "○"} {task.label}
                          </p>
                          {task.done ? (
                            <span className="text-[9px] text-moss/50">完成</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onboardingAction(task.label)}
                              className="min-h-8 rounded-lg border border-gold/20 px-2.5 text-[9px] text-gold/80"
                            >
                              去完成 →
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {onboardingDone && (
                      <button
                        type="button"
                        onClick={handleClaimOnboarding}
                        className="mt-3 min-h-10 w-full rounded-xl border border-gold/30 bg-gold/10 px-4 text-xs text-gold"
                      >
                        领取新手奖励 +20 契约 +500 金币
                      </button>
                    )}
                  </div>
                )}
                <BuildPanel
                  state={buildState}
                  error={buildError}
                  loggedIn={accountLoggedIn}
                  gold={save.gold}
                  busy={buildBusy}
                  onLogin={() => setShowSave(true)}
                  onContribute={handleBuildContribute}
                  onClaim={handleBuildClaim}
                />
                <div
                  id="facilities-panel"
                  tabIndex={-1}
                  className="mt-4 grid gap-3 outline-none sm:grid-cols-2 xl:grid-cols-3"
                >
                  {visibleItems.map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      save={save}
                      onBuy={handleBuy}
                      onUpgrade={handleUpgrade}
                    />
                  ))}
                </div>

                <div className="mt-5 rounded-2xl border border-gold/12 bg-ink/40 px-4 py-3">
                  <p className="text-[11px] leading-5 text-parchment/40">
                    自动保存 · 离线 {formatPercent(offlineEfficiency(save))} ·
                    上限 {formatDuration(cap)} · 设施 {totalFacilities}/8 · 总产出{" "}
                    {formatNumber(totalRatePerHour(save))}/小时
                  </p>
                </div>
              </>
            )}

            {tab === "gacha" && (
              <>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {BANNERS.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setBannerId(entry.id)}
                      className={`min-h-9 rounded-full px-3 text-[11px] transition ${
                        bannerId === entry.id
                          ? entry.currency === "starlight"
                            ? "bg-fuchsia-300/15 text-fuchsia-100"
                            : "bg-gold/15 text-gold"
                          : "text-parchment/45 hover:text-parchment/70"
                      }`}
                    >
                      {entry.id === "standard"
                        ? "常驻 · 星降的契约"
                        : `${entry.subtitle}${bannerIsEnded(entry, now) ? "（已结束）" : ""}`}
                    </button>
                  ))}
                </div>
                <div className="mt-3">
                  <GachaPanel
                    save={save}
                    banner={BANNER_BY_ID.get(bannerId) ?? BANNERS[0]}
                    busy={summoning || Boolean(pullResults) || Boolean(urMovie)}
                    now={now}
                    onPull={handlePull}
                    onOpenReview={() => setShowReview(true)}
                    storyArc={storyArcForBanner}
                    onOpenStoryArc={(preview) => {
                      const character = CHARACTER_BY_ID.get("hoshiori");
                      if (character) handleOpenStoryArc(character, preview);
                    }}
                  />
                </div>
              </>
            )}

            {tab === "expedition" && (
              <>
                <ExpeditionPanel
                  save={save}
                  now={now}
                  onStart={handleStartExpedition}
                  onClaim={handleClaimExpedition}
                  onExchange={handleExchangeExpedition}
                  onShopExchange={handleExchangeShop}
                  onGoGacha={() => setTab("gacha")}
                  onPaidStart={handlePaidStart}
                  onPaidClaim={handlePaidClaim}
                  onPaidExchange={handlePaidExchange}
                />
              </>
            )}

            {tab === "characters" && (
              <>
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["girls", "美少女"],
                      ["monsters", "魔兽"],
                      ["all", "全部"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCharacterFilter(id)}
                      className={`min-h-9 rounded-full px-3 text-[11px] transition ${
                        characterFilter === id
                          ? "bg-gold/15 text-gold"
                          : "text-parchment/45 hover:text-parchment/70"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <span className="ml-auto self-center text-[10px] text-parchment/30">
                    已收集{" "}
                    {
                      visibleCharacters.filter(
                        (character) =>
                          save.characters[character.id]?.owned,
                      ).length
                    }
                    /{visibleCharacters.length}
                  </span>
                </div>
                {characterFilter === "monsters" && (
                  <div
                    id="monster-milestones"
                    className="mt-3 rounded-2xl border border-gold/12 bg-ink/40 p-4"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gold/60">魔兽图鉴</span>
                      <span className="text-parchment/50">
                        {monsterOwnedCount}/{monsterTotal}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/60">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-gold/60 to-moss/60"
                        style={{
                          width: `${(monsterOwnedCount / monsterTotal) * 100}%`,
                        }}
                      />
                    </div>
                    {(() => {
                      const next = MONSTER_MILESTONES.find(
                        (milestone) =>
                          !(
                            save.claimedMonsterMilestones?.includes(
                              milestone.count,
                            ) ?? false
                          ) && monsterOwnedCount < milestone.count,
                      );
                      return next ? (
                        <p className="mt-2 text-[10px] text-parchment/35">
                          距离下一阶段还差{" "}
                          {next.count - monsterOwnedCount} 只 · 奖励 +
                          {next.contracts} 契约 +{next.gold} 金币
                        </p>
                      ) : null;
                    })()}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {MONSTER_MILESTONES.map((milestone) => {
                        const claimed =
                          save.claimedMonsterMilestones?.includes(
                            milestone.count,
                          ) ?? false;
                        const ready =
                          monsterOwnedCount >= milestone.count && !claimed;
                        return (
                          <button
                            key={milestone.count}
                            type="button"
                            disabled={!ready}
                            onClick={() => claimMonsterMilestone(milestone)}
                            className={`min-h-9 rounded-full border px-3 text-[10px] transition ${
                              claimed
                                ? "border-moss/20 bg-moss/5 text-moss/50"
                                : ready
                                  ? "border-gold/30 bg-gold/10 text-gold"
                                  : "border-white/8 text-parchment/30"
                            }`}
                          >
                            {milestone.count} 种 ·{" "}
                            {claimed
                              ? "已领取"
                              : `+${milestone.contracts} 契约 +${milestone.gold} 金币`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {characterFilter === "monsters" ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-5">
                    {visibleCharacters.map((character) => (
                      <MonsterCard
                        key={character.id}
                        character={character}
                        save={save}
                        onOpen={setSelectedCharacter}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {visibleCharacters.map((character) => (
                      <CharacterCard
                        key={character.id}
                        character={character}
                        save={save}
                        onEquip={handleEquip}
                        onStarUp={handleStarUp}
                        onOpen={setSelectedCharacter}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <footer className="mt-6 pb-6 text-center text-[10px] leading-5 text-parchment/25">
          星渡公会 · 独立小游戏 · 本机存档 + 可选游局账号云存档
          {activeCharacter ? ` · 当前岗位：${activeCharacter.name}` : ""}
        </footer>
      </main>

      <FeaturePanelHost
        feature={activeFeature}
        onClose={() => setActiveFeature(null)}
      >
        {activeFeature === "inventory" && (
          <InventoryPanel save={save} now={now} />
        )}
        {activeFeature === "daily" && (
          <DailyTasksPanel
            save={save}
            onClaim={handleClaimDailyTask}
            onAction={handleDailyTaskAction}
          />
        )}
        {activeFeature === "leaderboard" && (
          <LeaderboardPanel
            save={save}
            refreshKey={leaderboardVersion}
            accountLoggedIn={accountLoggedIn}
            onClaimWeekly={handleClaimWeeklyGoal}
            onRename={handleRenamePlayer}
          />
        )}
      </FeaturePanelHost>

      {summoning && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="招募中"
        >
          <div className="summon-stars" />
          <div className="summon-runes" />
          <div className="summon-beam" />
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <span
              key={index}
              className="summon-spark"
              style={{
                left: `${14 + index * 14}%`,
                top: `${28 + (index % 3) * 16}%`,
                animationDelay: `${index * 0.22}s`,
              }}
            />
          ))}
          <div
            className={`summon-ring ${
              summonHasUR ? "summon-ur" : summonHasSSR ? "summon-ssr" : ""
            }`}
          />
          <div
            className={`summon-ring summon-ring-inner ${
              summonHasUR ? "summon-ur" : summonHasSSR ? "summon-ssr" : ""
            }`}
          />
          <div
            className={`summon-core ${
              summonHasUR ? "summon-ur" : summonHasSSR ? "summon-ssr" : ""
            }`}
          />
          <p className="relative z-10 text-[10px] tracking-[0.4em] text-gold/60">
            {summonHasUR ? "UR" : summonHasSSR ? "SSR" : "星降的契约"}
          </p>
          <p className="relative z-10 mt-2 font-display text-2xl text-gold">
            {summonHasUR
              ? "星海回应了你的召唤…"
              : summonHasSSR
                ? "金色的星门正在开启…"
                : "正在回应你的召唤…"}
          </p>
          <button
            type="button"
            onClick={skipSummon}
            className="relative z-10 mt-8 min-h-10 rounded-full border border-gold/25 bg-ink/60 px-5 text-xs text-parchment/50 transition hover:text-parchment"
          >
            跳过
          </button>
        </div>
      )}

      {urMovie && (
        <MovieOverlay
          movie={urMovie.movie}
          name={urMovie.name}
          title={urMovie.title}
          rarity={urMovie.rarity}
          onDone={finishUrMovie}
        />
      )}

      {pullResults && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="招募结果"
        >
          {pullHasUR && <div className="ur-burst" />}
          <div className="relative max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-gold/30 bg-ink/95 bg-[radial-gradient(circle_at_50%_0%,rgba(216,181,106,0.18),transparent_58%)] p-5 shadow-2xl">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[10px] tracking-[0.35em] text-gold/55">
                  招募结果
                </p>
                <h2 className="mt-1 font-display text-2xl text-gold">
                  星降的回应
                </h2>
              </div>
              <p className="text-[10px] text-parchment/45">
                UR {pullCounts.UR} · SSR {pullCounts.SSR} · SR{" "}
                {pullCounts.SR} · R {pullCounts.R}
                {pullNewCount > 0 ? ` · 新角色 ${pullNewCount}` : ""}
              </p>
            </div>

            {(pullHasUR || pullHasSSR) && (
              <p
                className={`ssr-flash mt-3 rounded-full border px-4 py-1 text-center text-xs tracking-[0.3em] ${
                  pullHasUR
                    ? "border-fuchsia-300/40 bg-gradient-to-r from-gold/15 via-fuchsia-300/10 to-sky-300/15 text-white"
                    : "border-gold/40 bg-gold/10 text-gold"
                }`}
              >
                {pullHasUR ? "UR 契约成立" : "SSR 契约成立"}
              </p>
            )}

            {singleResult && singleCharacter ? (
              <div className="mx-auto mt-4 w-full max-w-[300px]">
                <div
                  className={`animate-result relative overflow-hidden rounded-3xl border-2 bg-panel ${RARITY_STYLE[singleResult.rarity]} ${
                    singleResult.rarity === "SSR" ||
                    singleResult.rarity === "UR"
                      ? "ssr-glow"
                      : ""
                  }`}
                >
                  <img
                    src={singleCharacter.art.card}
                    alt={singleCharacter.name}
                    className="aspect-[3/4] w-full object-cover object-[50%_8%]"
                    onError={(event) => {
                      event.currentTarget.src = singleCharacter.art.main;
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/10 to-transparent" />
                  <div className="absolute inset-x-4 bottom-4">
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded-full border px-2.5 py-1 text-[10px] ${RARITY_STYLE[singleResult.rarity]}`}
                      >
                        {singleResult.rarity}
                      </span>
                      {singleResult.isNew && (
                        <span className="rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] tracking-widest text-gold">
                          NEW
                        </span>
                      )}
                    </div>
                    <p className="mt-2 font-display text-3xl text-gold drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                      {singleCharacter.name}
                    </p>
                    <p className="text-[10px] tracking-[0.2em] text-parchment/60">
                      {singleCharacter.race} · {singleCharacter.title}
                    </p>
                    <p className="mt-1 text-[11px] text-parchment/55">
                      {singleResult.isNew
                        ? "新角色加入公会"
                        : `重复获得 · 信物 +${singleResult.shards}`}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2 [perspective:1000px] sm:grid-cols-5">
                {pullResults.map((result, index) => {
                  if (result.kind === "shards") {
                    return (
                      <div
                        key={`shards-${index}`}
                        className="card-flip rounded-xl border border-white/8 bg-ink/50 px-3 py-4 text-center text-sm text-parchment/55"
                        style={{ animationDelay: `${index * 55}ms` }}
                      >
                        记忆碎片 ×{result.amount}
                      </div>
                    );
                  }
                  const character = CHARACTER_BY_ID.get(result.characterId);
                  const highRarity =
                    result.rarity === "SSR" || result.rarity === "UR";
                  return (
                    <div
                      key={`${result.characterId}-${index}`}
                      className={`card-flip relative aspect-[3/4] overflow-hidden rounded-xl border-2 ${RARITY_STYLE[result.rarity]} ${
                        highRarity ? "ssr-glow" : ""
                      }`}
                      style={{ animationDelay: `${index * 55}ms` }}
                    >
                      {character && (
                        <img
                          src={
                            highRarity
                              ? character.art.card
                              : character.art.avatar
                          }
                          alt={character.name}
                          className="h-full w-full object-cover"
                          onError={(event) => {
                            event.currentTarget.style.display = "none";
                          }}
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/10 to-transparent" />
                      <div className="absolute inset-x-2 bottom-1.5">
                        <p className="truncate font-display text-sm text-parchment">
                          {character?.name ?? result.characterId}
                        </p>
                        <div className="flex items-center justify-between text-[9px]">
                          <span className="text-gold/80">{result.rarity}</span>
                          <span className="text-parchment/50">
                            {result.isNew ? "NEW" : `+${result.shards}`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4">
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">新角色</p>
                <p className="mt-0.5 text-gold">{pullNewCount} 名</p>
              </div>
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">重复转化</p>
                <p className="mt-0.5 text-violet-200">
                  {pullDuplicateCount} 名 · +{pullShardTotal} 信物
                </p>
              </div>
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">距离 SSR 保底</p>
                <p className="mt-0.5 text-gold">{pullUntilSSR} 抽</p>
              </div>
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">距离 UR 保底</p>
                <p className="mt-0.5 text-fuchsia-200">{pullUntilUR} 抽</p>
              </div>
            </div>
            {pullDuplicateCount > 0 && (
              <p className="mt-2 text-center text-[9px] text-parchment/35">
                重复角色已自动转为信物，可在角色页升星。
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setPullResults(null);
                  setTab("characters");
                }}
                className="min-h-11 flex-1 rounded-xl border border-moss/30 bg-moss/10 text-sm font-medium text-moss transition hover:bg-moss/15"
              >
                去角色页
              </button>
              <button
                type="button"
                disabled={resultWallet < nextPullCost}
                onClick={() => {
                  setPullResults(null);
                  handlePull(nextPullCount);
                }}
                className="min-h-11 flex-1 rounded-xl border border-gold/20 bg-panel/60 text-sm text-parchment/60 transition enabled:hover:text-gold disabled:opacity-35"
              >
                {lastPullWasTen ? "再来十连" : "再抽一次"} · {nextPullCost}{" "}
                {resultBanner.currency === "starlight" ? "星缘契约" : "契约"}
              </button>
              <button
                type="button"
                onClick={() => setPullResults(null)}
                className="min-h-11 flex-1 rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
              >
                收下
              </button>
            </div>
          </div>
        </div>
      )}

      {offlineReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="离线收益"
        >
          <div className="gold-frame w-full max-w-md rounded-3xl bg-panel p-6">
            <p className="text-[10px] tracking-[0.35em] text-gold/55">
              欢迎回来
            </p>
            <h2 className="mt-1 font-display text-2xl text-gold">
              莉西亚一直在等你
            </h2>
            <p className="mt-3 text-sm leading-6 text-parchment/65">
              你离开了 {formatDuration(offlineReport.elapsedSeconds)}，公会按{" "}
              {formatPercent(offlineReport.efficiency)} 效率结算了{" "}
              {formatDuration(offlineReport.effectiveSeconds)} 的委托收益。
            </p>
            <p className="mt-4 font-display text-3xl text-gold">
              +{formatNumber(offlineReport.gain)} 金币
            </p>
            {offlineReport.capped && (
              <p className="mt-1 text-[11px] text-gold/50">
                已达到当前离线收益上限。升级怀表或时之沙漏可以延长。
              </p>
            )}
            <button
              type="button"
              onClick={() => setOfflineReport(null)}
              className="mt-6 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
            >
              回到公会
            </button>
          </div>
        </div>
      )}

      {expeditionReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="远征归来"
        >
          <div className="gold-frame max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-panel p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] tracking-[0.35em] text-gold/55">
                  远征归来
                </p>
                <h2 className="mt-1 font-display text-2xl text-parchment">
                  {expeditionReport.locationName}
                </h2>
                <p className="mt-1 text-[11px] text-parchment/45">
                  历时 {expeditionReport.durationHours} 小时 · 队伍已安全返回
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-[10px] ${
                  expeditionReport.reward.grade === "S"
                    ? "border-gold/40 bg-gold/10 text-gold"
                    : expeditionReport.reward.grade === "A"
                      ? "border-fuchsia-300/30 bg-fuchsia-300/10 text-fuchsia-100"
                      : expeditionReport.reward.grade === "B"
                        ? "border-violet-300/30 bg-violet-300/10 text-violet-100"
                        : "border-white/10 text-parchment/45"
                }`}
              >
                {expeditionReport.reward.grade} 级
              </span>
            </div>

            <div className="mt-4 flex items-end gap-2">
              {expeditionReport.character && (
                <div className="text-center">
                  <img
                    src={expeditionReport.character.art.avatar}
                    alt={expeditionReport.character.name}
                    className="h-12 w-12 rounded-full border border-gold/30 object-cover"
                  />
                  <p className="mt-1 text-[9px] text-parchment/45">
                    {expeditionReport.character.name}
                  </p>
                </div>
              )}
              {expeditionReport.monsters.map((monster) => (
                <div key={monster.id} className="text-center">
                  <img
                    src={monster.art.avatar}
                    alt={monster.name}
                    className="h-10 w-10 rounded-full border border-gold/15 object-cover"
                  />
                  <p className="mt-1 text-[9px] text-parchment/35">
                    {monster.name}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">金币</p>
                <p className="mt-0.5 text-gold">
                  +{formatNumber(expeditionReport.reward.gold)}
                </p>
              </div>
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">勋章</p>
                <p className="mt-0.5 text-gold">
                  +{expeditionReport.reward.medals}
                </p>
              </div>
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">
                  {expeditionReport.reward.materialName}
                </p>
                <p className="mt-0.5 text-parchment/75">
                  ×{expeditionReport.reward.materialAmount}
                </p>
              </div>
              <div className="rounded-xl border border-gold/10 bg-ink/45 px-3 py-2">
                <p className="text-parchment/35">探索积分</p>
                <p className="mt-0.5 text-violet-200">
                  +{expeditionReport.reward.explorePoints}
                </p>
              </div>
              {expeditionReport.reward.starlight > 0 && (
                <div className="col-span-2 rounded-xl border border-fuchsia-300/15 bg-fuchsia-300/5 px-3 py-2">
                  <p className="text-parchment/35">星缘契约</p>
                  <p className="mt-0.5 text-fuchsia-200">
                    +{expeditionReport.reward.starlight}
                  </p>
                </div>
              )}
            </div>

            <p className="mt-4 rounded-xl bg-ink/40 px-3 py-2 text-[11px] leading-6 text-parchment/55">
              「{expeditionReport.quote}」
              {expeditionReport.character && (
                <span className="ml-1 text-parchment/30">
                  — {expeditionReport.character.name}
                </span>
              )}
            </p>
            <p className="mt-2 text-[9px] text-parchment/30">
              探索积分已计入本周全服目标，奖励已写入当前存档。
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setExpeditionReport(null)}
              className="mt-4 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
            >
              收下收获
            </button>
          </div>
        </div>
      )}

      {selectedCharacter && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedCharacter.name}详情`}
        >
          <div className="gold-frame max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-panel">
            <div className="grid md:grid-cols-[0.85fr_1.15fr]">
              <div className="relative min-h-[320px] md:min-h-[420px]">
                <img
                  src={selectedCharacter.art.main}
                  alt={selectedCharacter.name}
                  className="absolute inset-0 h-full w-full object-cover object-[50%_0%]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/10 to-transparent" />
                <div className="absolute bottom-4 left-4">
                  <p className="font-display text-3xl text-gold">
                    {selectedCharacter.name}
                  </p>
                  <p className="text-[10px] tracking-[0.25em] text-parchment/60">
                    {selectedCharacter.race} · {selectedCharacter.title}
                  </p>
                </div>
              </div>
              <div className="space-y-3 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-1 text-[10px] ${RARITY_STYLE[selectedCharacter.rarity]}`}
                    >
                      {selectedCharacter.rarity}
                    </span>
                    {selectedOwned &&
                      selectedCharacter.rarity === "UR" &&
                      selectedCharacter.voice && (
                      <button
                        type="button"
                        onClick={() =>
                          playVoice(selectedCharacter.id, "greeting_01")
                        }
                        className="min-h-8 rounded-full border border-gold/20 px-2.5 text-[10px] text-gold/70 transition hover:bg-gold/10"
                      >
                        语音
                      </button>
                    )}
                    {selectedMovie && (
                      <button
                        type="button"
                        onClick={() => {
                          playVoice(selectedCharacter.id, "recruit");
                          setUrVideoOpen(true);
                        }}
                        className="min-h-8 rounded-full border border-fuchsia-300/30 bg-fuchsia-300/10 px-2.5 text-[10px] text-fuchsia-100 transition hover:bg-fuchsia-300/15"
                      >
                        {selectedCharacter.art.recruitMovie
                          ? "招募动画"
                          : "角色 PV"}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCharacter(null)}
                    className="min-h-9 rounded-lg px-2 text-xs text-parchment/50 hover:text-parchment"
                  >
                    关闭
                  </button>
                </div>
                <p className="text-sm leading-6 text-parchment/70">
                  {selectedCharacter.personality}
                </p>
                {!selectedOwned && (
                  <p className="rounded-xl border border-gold/10 bg-ink/40 px-3 py-2 text-[10px] leading-5 text-parchment/40">
                    招募后解锁角色语音与招募动画。
                  </p>
                )}
                {selectedOwned ? (
                  <>
                    <div className="rounded-2xl border border-gold/12 bg-ink/40 p-4 text-[12px] leading-6 text-parchment/60">
                      <p>
                        岗位：{selectedCharacter.post.name}（
                        {selectedCharacter.post.facilities
                          .map((id) => ITEMS.find((item) => item.id === id)?.name)
                          .filter(Boolean)
                          .join(" / ")}
                        ）+{formatPercent(selectedCharacter.post.bonus)}
                      </p>
                      <p>
                        全局：金币产出 +
                        {formatPercent(selectedCharacter.globalBonus)}
                      </p>
                      <p className="text-moss/80">
                        专属：{selectedCharacter.unique}
                      </p>
                    </div>
                    {(() => {
                      const characterId = selectedCharacter.id;
                      const affection =
                        save.characters[characterId]?.affection ?? 0;
                      const stage = monsterEvolutionStage(save, characterId);
                      const cost = monsterEvolutionCost(save, characterId);
                      const check = canEvolveMonster(save, characterId);
                      const nextReward = AFFECTION_REWARDS.find(
                        (reward) => affection < reward.threshold,
                      );
                      const story = CHARACTER_STORIES[characterId];
                      const storyRead =
                        save.viewedStories?.includes(characterId) ?? false;
                      const storyArc = CHARACTER_STORY_ARCS[characterId];
                      const storyArcCompleted =
                        save.characterStories?.[characterId]?.completedActs
                          .length ?? 0;
                      return (
                        <>
                          <div className="rounded-xl bg-ink/40 px-4 py-3 text-[12px]">
                            <div className="flex items-center justify-between">
                              <span className="text-parchment/40">好感度</span>
                              <span className="text-gold">
                                Lv.{affectionLevel(affection)} · {affection}/100
                              </span>
                            </div>
                            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/70">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-gold/60 to-fuchsia-300/60"
                                style={{ width: `${affection}%` }}
                              />
                            </div>
                            <p className="mt-1 text-[9px] leading-5 text-parchment/30">
                              整理委托、招募、远征归来都会提升好感；20 / 40 /
                              60 / 80 / 100 各有一档奖励。
                            </p>
                            {affectionRewardReady(save, characterId) ? (
                              <button
                                type="button"
                                onClick={() => handleClaimAffection(characterId)}
                                className="mt-2 min-h-9 w-full rounded-lg border border-gold/30 bg-gold/10 text-[11px] text-gold"
                              >
                                领取好感度奖励
                              </button>
                            ) : nextReward ? (
                              <p className="mt-2 text-[10px] text-parchment/35">
                                下一档：{nextReward.threshold} 好感 ·{" "}
                                {nextReward.gold} 金币 +{nextReward.contracts}{" "}
                                契约
                              </p>
                            ) : (
                              <p className="mt-2 text-[10px] text-moss/70">
                                好感度奖励已全部领取
                              </p>
                            )}
                          </div>
                          {storyArc ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenStoryArc(selectedCharacter)
                              }
                              className="w-full rounded-2xl border border-fuchsia-300/25 bg-fuchsia-300/10 px-4 py-3 text-left transition hover:bg-fuchsia-300/15"
                            >
                              <p className="text-[10px] tracking-[0.2em] text-fuchsia-200/70">
                                角色专属剧情 · 永久开放
                              </p>
                              <p className="mt-1 text-[12px] text-parchment/80">
                                {storyArc.title}
                              </p>
                              <p className="mt-1 text-[9px] text-parchment/35">
                                已完成 {storyArcCompleted}/{storyArc.acts.length}{" "}
                                幕 · 点击查看剧情档案
                              </p>
                            </button>
                          ) : (
                            story &&
                            (affection >= story.threshold ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenStory(selectedCharacter)
                                }
                                className="w-full rounded-2xl border border-fuchsia-300/25 bg-fuchsia-300/10 px-4 py-3 text-left transition hover:bg-fuchsia-300/15"
                              >
                                <p className="text-[10px] tracking-[0.2em] text-fuchsia-200/70">
                                  {storyRead ? "已记录 · 角色事件" : "角色事件已解锁"}
                                </p>
                                <p className="mt-1 text-[12px] text-parchment/80">
                                  {story.title}
                                </p>
                                <p className="mt-1 text-[9px] text-parchment/35">
                                  {storyRead ? "点击重看" : "点击阅读"} · 不额外发放数值奖励
                                </p>
                              </button>
                            ) : (
                              <p className="rounded-xl border border-white/5 bg-ink/30 px-3 py-2 text-[9px] leading-5 text-parchment/30">
                                好感 {story.threshold} 解锁角色事件「{story.title}」
                              </p>
                            ))
                          )}
                          {selectedCharacter.rarity === "R" && (
                            <div className="rounded-2xl border border-gold/15 bg-ink/40 p-4 text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="text-gold/70">魔兽进化</span>
                                <span className="text-gold">
                                  {"★".repeat(stage)}
                                  {"☆".repeat(3 - stage)}
                                </span>
                              </div>
                              <p className="mt-1 text-parchment/45">
                                每阶岗位加成 +1%，远征适配度 +2。
                              </p>
                              {cost ? (
                                <>
                                  <p className="mt-1 text-parchment/50">
                                    需要：魔兽信物 {cost.shards} ·{" "}
                                    {cost.materialName} {cost.materialAmount}
                                  </p>
                                  <button
                                    type="button"
                                    disabled={!check.ok}
                                    onClick={() =>
                                      handleEvolveMonster(characterId)
                                    }
                                    className="mt-2 min-h-9 w-full rounded-lg border border-gold/30 bg-gold/10 text-[11px] text-gold transition enabled:hover:bg-gold/20 disabled:opacity-35"
                                  >
                                    进化至 {stage + 1} 阶
                                  </button>
                                </>
                              ) : (
                                <p className="mt-1 text-moss/80">已满阶</p>
                              )}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </>
                ) : (
                  <p className="text-[12px] leading-6 text-parchment/45">
                    尚未加入公会。通过招募契约有机会遇见她。
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {storyCharacter && CHARACTER_STORIES[storyCharacter.id] && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${storyCharacter.name}角色事件`}
        >
          <div className="gold-frame max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-3xl bg-panel">
            <div className="relative h-40 overflow-hidden">
              <img
                src={storyCharacter.art.stage}
                alt={storyCharacter.name}
                className="absolute inset-0 h-full w-full object-cover object-[50%_12%]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-panel via-ink/40 to-transparent" />
              <div className="absolute bottom-3 left-4 flex items-center gap-2">
                <img
                  src={storyCharacter.art.avatar}
                  alt=""
                  className="h-10 w-10 rounded-full border border-gold/30 object-cover"
                />
                <div>
                  <p className="text-[9px] tracking-[0.25em] text-gold/60">
                    角色事件 · 好感 {CHARACTER_STORIES[storyCharacter.id].threshold}
                  </p>
                  <p className="font-display text-xl text-parchment">
                    {CHARACTER_STORIES[storyCharacter.id].title}
                  </p>
                </div>
              </div>
            </div>
            <div className="space-y-3 p-5 text-[12px] leading-7 text-parchment/70">
              {CHARACTER_STORIES[storyCharacter.id].paragraphs.map(
                (paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ),
              )}
            </div>
            <div className="border-t border-white/5 p-4">
              <button
                type="button"
                autoFocus
                onClick={() => setStoryCharacter(null)}
                className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
              >
                收下记录
              </button>
            </div>
          </div>
        </div>
      )}

      {storyArcCharacter && (
        <CharacterStoryModal
          save={save}
          character={storyArcCharacter}
          preview={storyArcPreview}
          onClose={() => {
            setStoryArcCharacter(null);
            setStoryArcPreview(false);
          }}
          onCompleteAct={handleCompleteStoryAct}
        />
      )}

      {urVideoOpen && selectedMovie && selectedCharacter && (
        <MovieOverlay
          movie={selectedMovie}
          name={selectedCharacter.name}
          title={selectedCharacter.title}
          rarity={selectedCharacter.rarity}
          mode="pv"
          onDone={() => setUrVideoOpen(false)}
        />
      )}

      {showHelp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="资源与规则说明"
        >
          <div className="gold-frame max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-panel p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl text-gold">资源与规则</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="min-h-9 rounded-lg px-2 text-xs text-parchment/50 hover:text-parchment"
              >
                关闭
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-6 text-parchment/50">
              核心循环：经营赚金币 → 招募伙伴 → 培养角色/魔兽 → 远征拿资源
              → 全服周目标奖励 → 继续经营。
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {RESOURCE_HELP.map((resource) => (
                <div
                  key={resource.name}
                  className="rounded-xl border border-gold/10 bg-ink/40 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] text-parchment/80">
                      {resource.name}
                    </p>
                    <span className="rounded-full border border-gold/20 px-2 text-[9px] text-gold/60">
                      {resource.tag}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] leading-5 text-parchment/45">
                    {resource.desc}
                  </p>
                  <p className="mt-1 text-[9px] leading-5 text-parchment/30">
                    来源：{resource.source}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-violet-300/15 bg-violet-300/5 px-3 py-2 text-[10px] leading-6 text-parchment/50">
              <p className="text-violet-200/80">抽卡与保底</p>
              <p>
                游戏内不展示具体概率，只展示保底：60 抽内必得 SSR
                或更高；星织限定池 120 抽内必得 UR，十连至少 1 名 SR。
              </p>
              <p>
                常驻池不产出 UR，SSR 不分限定；星织限定池使用星缘契约，只有 UR 是限定。
              </p>
            </div>
            <div className="mt-2 rounded-xl border border-gold/10 bg-ink/40 px-3 py-2 text-[10px] leading-6 text-parchment/45">
              <p className="text-gold/70">存档</p>
              <p>
                进度自动保存在本机浏览器；登录游局账号后可手动同步账号云存档。
                换设备或清缓存前也可以导出存档码，最近 3 份备份可在「存档」里恢复。
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowHelp(false);
                setShowReview(true);
              }}
              className="mt-4 min-h-10 w-full rounded-xl border border-gold/25 bg-gold/5 text-xs text-gold/80 transition hover:bg-gold/10"
            >
              查看公会回顾 →
            </button>
          </div>
        </div>
      )}

      {showReview && (
        <GuildReview save={save} onClose={() => setShowReview(false)} />
      )}

      {showSave && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="存档"
        >
          <div className="gold-frame max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-panel p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl text-gold">存档</h2>
              <button
                type="button"
                onClick={() => setShowSave(false)}
                className="min-h-9 rounded-lg px-2 text-xs text-parchment/50 hover:text-parchment"
              >
                关闭
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-parchment/45">
              游客进度自动保存在本机；登录游局账号后，进度由服务器保存，
              每个操作成功后自动落库。
            </p>
            <p className="mt-1 text-[9px] leading-5 text-parchment/30">
              档案 ID：{save.profileId?.slice(0, 8) ?? "—"} ·
              排行榜身份跟随游局账号。
            </p>
            <AccountPanel notify={notify} />
            <p className="mt-3 rounded-xl border border-violet-300/15 bg-violet-300/[0.04] px-3 py-2 text-[10px] leading-5 text-violet-100/50">
              同步码云存档已停用，请使用游局账号登录。
            </p>

            <label className="mt-4 block text-[10px] tracking-widest text-gold/55">
              导出存档码
            </label>
            <textarea
              readOnly
              value={exportSaveCode(save)}
              rows={3}
              className="mt-1 w-full resize-none rounded-xl border border-gold/15 bg-ink/60 p-3 text-[10px] text-parchment/60 outline-none"
            />
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-10 flex-1 rounded-xl border border-gold/25 bg-gold/10 text-xs text-gold"
              >
                复制存档码
              </button>
            </div>

            {!accountLoggedIn && (
              <>
            <label className="mt-5 block text-[10px] tracking-widest text-gold/55">
              导入存档码
            </label>
            <textarea
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              rows={3}
              placeholder="SG2...."
              className="mt-1 w-full resize-none rounded-xl border border-gold/15 bg-ink/60 p-3 text-[10px] text-parchment/70 outline-none placeholder:text-parchment/20"
            />
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={handleImport}
                disabled={!importText.trim()}
                className="min-h-10 flex-1 rounded-xl border border-moss/35 bg-moss/10 text-xs text-moss disabled:opacity-35"
              >
                导入并覆盖
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="min-h-10 rounded-xl border border-red-400/25 bg-red-400/5 px-4 text-xs text-red-300/80"
              >
                重置
              </button>
            </div>
              </>
            )}

            {!accountLoggedIn && saveBackups.length > 0 && (
              <div className="mt-5 border-t border-white/8 pt-4">
                <p className="text-[10px] tracking-widest text-gold/55">
                  最近备份（最多 3 份）
                </p>
                <div className="mt-2 space-y-1.5">
                  {saveBackups.map((backup, index) => {
                    const girls = Object.keys(backup.data.characters).filter(
                      (id) =>
                        backup.data.characters[id]?.owned &&
                        CHARACTER_BY_ID.get(id)?.rarity !== "R",
                    ).length;
                    const monsters = Object.keys(backup.data.characters).filter(
                      (id) =>
                        backup.data.characters[id]?.owned &&
                        CHARACTER_BY_ID.get(id)?.rarity === "R",
                    ).length;
                    return (
                      <div
                        key={`${backup.at}-${index}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/10 bg-ink/40 px-3 py-2"
                      >
                        <div>
                          <p className="text-[10px] text-parchment/65">
                            {BACKUP_REASON_LABEL[backup.reason] ??
                              backup.reason}{" "}
                            ·{" "}
                            {new Date(backup.at).toLocaleString("zh-CN", {
                              hour12: false,
                            })}
                          </p>
                          <p className="text-[9px] text-parchment/35">
                            金币 {formatNumber(backup.data.gold)} · 美少女{" "}
                            {girls}/6 · 魔兽 {monsters}/21
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreBackup(index)}
                          className="min-h-8 rounded-lg border border-gold/25 bg-gold/5 px-3 text-[10px] text-gold/80"
                        >
                          恢复
                        </button>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-[9px] leading-5 text-parchment/30">
                  备份只保存在本机浏览器，不能替代导出存档码；清除站点数据会一并删除。
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-gold/25 bg-ink/95 px-4 py-2 text-xs text-gold shadow-2xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
