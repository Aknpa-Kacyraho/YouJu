"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameForfeitButton } from "@/games/shared/GameForfeitButton";
import { GameFunFeedback } from "@/games/shared/GameFunFeedback";
import {
  ACTIONS,
  ACTION_TEXT,
  type ActionType,
  type TavernView,
  type Vote,
} from "../rules/types";
import {
  getCharacterScene,
  type SceneCharacter,
} from "../rules/scenes";
import { CharacterScene } from "./CharacterScene";
import { TavernIntro } from "./TavernIntro";

interface GamePlayerDto {
  seat: number;
  displayName: string;
  isAnonymous: boolean;
}

interface GameDto {
  gameId: string;
  gameName: string;
  roomCode: string | null;
  revision: number;
  phase: string;
  finished: boolean;
  selfSeat: number;
  submittedSeats: number[];
  players: GamePlayerDto[];
  view: TavernView;
  outcome?: { result?: string; reason?: string } | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
}

const CHARACTERS = [
  {
    id: "mira",
    name: "苍星美禄",
    role: "学生会长 · 委托与公共情报",
    image: "/games/hinoti-tavern/portraits/mira.png",
    action: "ask-mira" as ActionType,
    quote:
      "东区的异常魔力……学生会已经压下去了，但我不觉得那是结束。你愿意帮我看看吗？",
  },
  {
    id: "mizuori",
    name: "照上水织",
    role: "S 级探索者 · 迷宫与风险",
    image: "/games/hinoti-tavern/portraits/mizuori.png",
    action: "ask-mizuori" as ActionType,
    quote:
      "东区？我闻到了。你要是敢一个人去，我就把你拎回来。要组队就现在说。",
  },
  {
    id: "shiel",
    name: "希耶儿",
    role: "DemonsGear 2 号 · 演算特化",
    image: "/games/hinoti-tavern/portraits/shiel.svg",
    action: "ask-shiel" as ActionType,
    quote:
      "……东区的魔力波形，不像现有 DiveGear。我还在跑数据。别催。",
  },
] as const;

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

const SCENE_BY_ACTION: Partial<Record<ActionType, SceneCharacter>> = {
  "ask-mira": "mira",
  "ask-mizuori": "mizuori",
  "ask-shiel": "shiel",
};

const ENDING_TITLES: Record<string, string> = {
  "truth-all": "真相与每个人",
  "truth-partial": "真相，但有人空手而归",
  "mist-team": "共同守住的秘密",
  "mist-broken": "散场后的迷雾",
};

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as ApiEnvelope<unknown> | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

function dots(value: number) {
  return (
    <span className="inline-flex gap-1" aria-label={`${value} / 5`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className={`size-1.5 rounded-full ${
            index < value ? "bg-brand" : "bg-line"
          }`}
        />
      ))}
    </span>
  );
}

export function TavernBoard({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [game, setGame] = useState<GameDto | null>(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState<ActionType | null>(null);
  const [vote, setVote] = useState<Vote>("go");
  const [selectedId, setSelectedId] = useState<string>("mira");
  const [sceneCharacter, setSceneCharacter] = useState<SceneCharacter | null>(null);
  const [sceneChoice, setSceneChoice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const mounted = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot,
  );
  const introKey = `hinoti-tavern-intro:${gameId}`;
  const [introDismissed, setIntroDismissed] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return Boolean(window.localStorage.getItem(introKey));
    } catch {
      return false;
    }
  });

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/games/${encodeURIComponent(gameId)}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401) {
          router.push("/enter");
          return;
        }
        if (response.status === 403 || response.status === 404) {
          setGame(null);
          setError(await readError(response));
          return;
        }
        setError(await readError(response));
        return;
      }
      const payload = (await response.json()) as ApiEnvelope<{ game: GameDto }>;
      if (payload.data?.game) {
        setGame(payload.data.game);
        setError("");
      }
    } catch {
      setError("网络异常，请稍后重试。");
    }
  }, [gameId, router]);

  useEffect(() => {
    const kick = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), 2000);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [refresh]);

  const view = game?.view;
  const submitted = game?.submittedSeats.includes(game.selfSeat) ?? false;
  const finished = Boolean(game?.finished) || view?.phase === "finished";
  const cancelled = game?.outcome?.result === "CANCELLED";
  const showIntro =
    mounted &&
    !introDismissed &&
    !finished &&
    view?.day === 1 &&
    !submitted;
  const selected = CHARACTERS.find((entry) => entry.id === selectedId) ?? CHARACTERS[0];
  const sceneForAction =
    action && SCENE_BY_ACTION[action]
      ? getCharacterScene(SCENE_BY_ACTION[action]!, view?.day ?? 1)
      : null;
  const chosenSceneLabel = sceneForAction?.options.find(
    (option) => option.id === sceneChoice,
  )?.label;

  const playerNames = useMemo(
    () => new Map((game?.players ?? []).map((player) => [player.seat, player.displayName])),
    [game?.players],
  );

  function dismissIntro() {
    try {
      window.localStorage.setItem(introKey, "1");
    } catch {
      // 隐私模式下忽略。
    }
    setIntroDismissed(true);
  }

  function chooseCharacter(id: string, nextAction: ActionType) {
    setSelectedId(id);
    if (id === "mira" || id === "mizuori" || id === "shiel") {
      setSceneCharacter(id);
    } else {
      setAction(nextAction);
      setSceneChoice(null);
    }
  }

  function selectAction(key: ActionType) {
    if (submitted || finished) return;
    const scene = SCENE_BY_ACTION[key];
    if (scene) {
      setSceneCharacter(scene);
      return;
    }
    setAction(key);
    setSceneChoice(null);
  }

  function applySceneChoice(choiceId: string) {
    if (!sceneCharacter) return;
    const character = CHARACTERS.find((entry) => entry.id === sceneCharacter);
    if (!character) return;
    setAction(character.action);
    setSceneChoice(choiceId);
    setSelectedId(character.id);
    setSceneCharacter(null);
  }

  async function submit() {
    if (!view || !action || submitting || submitted || finished) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`/api/games/${encodeURIComponent(gameId)}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionId: crypto.randomUUID(),
          type: "day",
          payload: {
            action,
            vote,
            ...(sceneChoice ? { choice: sceneChoice } : {}),
          },
        }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setAction(null);
      setSceneChoice(null);
      await refresh();
    } catch {
      setError("提交结果未知，请刷新确认。");
    } finally {
      setSubmitting(false);
    }
  }

  if (!game || !view) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <p className="text-[15px] text-ink-muted">{error || "正在读取对局…"}</p>
        <Link
          href="/rooms"
          className="mt-8 min-h-11 rounded-full border border-brand/30 bg-brand/10 px-5 text-[15px] leading-[44px] text-brand"
        >
          返回房间
        </Link>
      </main>
    );
  }

  return (
    <main className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(900px 500px at 18% 0%, rgba(201,164,106,0.16), transparent 60%), radial-gradient(800px 500px at 90% 8%, rgba(80,120,180,0.14), transparent 55%), linear-gradient(180deg, #0d1526 0%, #0a101c 55%, #070b12 100%)",
        }}
      />
      {showIntro ? <TavernIntro onDone={dismissIntro} /> : null}
      {sceneCharacter && !finished && !submitted ? (
        <CharacterScene
          character={sceneCharacter}
          day={view?.day ?? 1}
          onChoose={applySceneChoice}
          onClose={() => setSceneCharacter(null)}
        />
      ) : null}

      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <Link
            href={game.roomCode ? `/rooms/${game.roomCode}` : "/rooms"}
            className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-brand"
          >
            ← 返回房间
          </Link>
          <p className="mt-2 text-xs tracking-[0.25em] text-brand">HINOTI TAVERN</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink">日之地酒馆</h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            第 {Math.min(view.day, view.totalDays)} / {view.totalDays} 日 ·{" "}
            {finished ? "对局已结束" : submitted ? "已提交，等待其他玩家" : "选择今日行动"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            className={`min-h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted hover:text-brand ${FOCUS_RING}`}
          >
            刷新
          </button>
          <GameForfeitButton
            gameId={game.gameId}
            roomCode={game.roomCode}
            finished={finished}
            playerCount={game.players.length}
            cooperative
          />
        </div>
      </header>

      {error ? (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="队伍资源">
        {[
          ["资金", `¥${view.resources.funds.toLocaleString("ja-JP")}`],
          ["体力", `${view.resources.stamina} / 7`],
          ["情报", String(view.resources.intel)],
          ["声望", String(view.resources.reputation)],
          ["线索", String(view.resources.clues)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-surface px-3 py-2">
            <p className="text-[11px] text-ink-muted">{label}</p>
            <p className="mt-0.5 text-lg font-semibold text-brand">{value}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.15fr)_minmax(0,0.95fr)]">
        <section className="flex flex-col gap-4">
          <div className="rounded-2xl border border-line bg-surface p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">今夜在酒馆</h2>
              <span className="text-[11px] text-ink-muted">点击角色选择互动</span>
            </div>
            <div className="mt-3 space-y-2">
              {CHARACTERS.map((character) => {
                const relation =
                  character.id === "mira"
                    ? view.you.relationships.mira
                    : character.id === "mizuori"
                      ? view.you.relationships.mizuori
                      : view.you.relationships.shiel;
                return (
                  <button
                    key={character.id}
                    type="button"
                    onClick={() => chooseCharacter(character.id, character.action)}
                    className={`flex w-full gap-3 rounded-xl border p-2 text-left transition-colors ${
                      selectedId === character.id
                        ? "border-brand/60 bg-brand/10"
                        : "border-line hover:border-brand/30"
                    } ${FOCUS_RING}`}
                  >
                    <span className="h-20 w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-raised">
                      {character.image ? (
                        <img
                          src={character.image}
                          alt={character.name}
                          className="h-full w-full object-cover object-top"
                        />
                      ) : (
                        <span className="flex h-full items-center justify-center px-1 text-center text-[10px] leading-4 text-ink-muted">
                          希耶儿
                          <br />
                          立绘待补
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium text-ink">
                        {character.name}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-4 text-ink-muted">
                        {character.role}
                      </span>
                      <span className="mt-2 flex items-center gap-2 text-[11px] text-brand">
                        关系 {dots(relation)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-brand/30 bg-brand/5 p-4">
            <h2 className="text-lg font-medium text-ink">你的秘密目标</h2>
            <p className="mt-1 text-[14px] leading-6 text-brand">{view.you.goalText}</p>
            <div className="mt-3 border-t border-line/60 pt-3">
              <p className="text-[11px] tracking-[0.18em] text-ink-muted">私人记录</p>
              <div className="mt-1 max-h-36 space-y-1 overflow-auto text-[12px] leading-5 text-ink-muted">
                {view.you.privateLog.slice(-6).map((line, index) => (
                  <p key={`${index}-${line}`}>{line}</p>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <article className="rounded-2xl bg-[#f2e4c8] p-5 text-[#201812] shadow-xl">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-[#201812]/50 pb-2">
              <strong className="whitespace-nowrap font-display text-xl tracking-[0.06em]">
                日之地探索者日报
              </strong>
              <span className="text-[9px] tracking-[0.12em] text-[#201812]/60">
                第 {String(view.day).padStart(2, "0")} 日 · 夕刊
              </span>
            </div>
            <h2 className="mt-3 font-display text-2xl leading-tight">
              {view.event.headline}
            </h2>
            <p className="mt-1 text-[13px] leading-6 text-[#201812]/75">
              {view.event.body}
            </p>
            <div className="my-3 h-px bg-[#201812]/20" />
            <p className="text-[13px] leading-6">
              <strong>今日传闻：</strong>
              {view.event.rumor}
            </p>
            <div className="my-3 h-px bg-[#201812]/20" />
            <div className="flex flex-wrap gap-2 text-[11px] text-[#201812]/75">
              <span className="rounded-full border border-[#201812]/25 px-2 py-1">
                团队协作 {view.party.teamwork}
              </span>
              <span className="rounded-full border border-[#201812]/25 px-2 py-1">
                猜疑 {view.party.suspicion}
              </span>
              <span className="rounded-full border border-[#201812]/25 px-2 py-1">
                玩家 {game.players.length} 人
              </span>
            </div>
            <p className="mt-3 text-right text-[10px] tracking-[0.1em] text-[#201812]/50">
              明日的情报，或许取决于今天的选择。
            </p>
          </article>

          <div className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-lg font-medium text-ink">酒馆记录</h2>
            <div className="mt-2 max-h-56 space-y-2 overflow-auto text-[12px] leading-5 text-ink-muted">
              {view.history.length === 0 ? (
                <p>还没有结算记录。第一天从今晚开始。</p>
              ) : (
                view.history.slice(-5).map((entry) => (
                  <div key={entry.day} className="border-b border-line/40 pb-2">
                    <p className="font-medium text-ink">
                      第 {entry.day} 日 · {entry.headline}
                    </p>
                    {entry.lines.map((line, index) => (
                      <p key={`${entry.day}-${index}`}>{line}</p>
                    ))}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="relative h-44 bg-surface-raised">
              {selected.image ? (
                <img
                  src={selected.image}
                  alt={selected.name}
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-ink-muted">
                  希耶儿的立绘还在路上
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-surface via-surface/70 to-transparent px-4 pb-2 pt-10">
                <h2 className="text-xl font-medium text-ink">{selected.name}</h2>
                <p className="text-[11px] text-ink-muted">{selected.role}</p>
              </div>
            </div>
            <div className="p-4">
              <p className="text-[14px] leading-7 text-ink">“{selected.quote}”</p>
              <button
                type="button"
                onClick={() => chooseCharacter(selected.id, selected.action)}
                className={`mt-3 min-h-11 rounded-full border border-brand/40 bg-brand/10 px-4 text-[14px] text-brand ${FOCUS_RING}`}
              >
                选择与{selected.name}互动
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">今日行动</h2>
              <span className="text-[11px] text-ink-muted">选择 1 项</span>
            </div>
            <div className="mt-3 grid gap-1.5">
              {ACTIONS.map((key) => {
                const info = ACTION_TEXT[key];
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={submitted || finished}
                    onClick={() => selectAction(key)}
                    className={`flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[13px] disabled:opacity-55 ${
                      action === key
                        ? "border-brand/60 bg-brand/10 text-brand"
                        : "border-line text-ink"
                    } ${FOCUS_RING}`}
                  >
                    <span>
                      <span className="block font-medium">{info.label}</span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">
                        {info.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 rounded-xl border border-line bg-surface-raised p-3">
              <p className="text-[12px] text-ink-muted">团队决定</p>
              <div className="mt-2 flex gap-2">
                {(
                  [
                    ["go", "前往东区"],
                    ["stay", "留在酒馆"],
                  ] as Array<[Vote, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={submitted || finished}
                    aria-pressed={vote === value}
                    onClick={() => setVote(value)}
                    className={`min-h-11 flex-1 rounded-full border px-3 text-[13px] disabled:opacity-55 ${
                      vote === value
                        ? "border-brand/60 bg-brand/15 text-brand"
                        : "border-line text-ink-muted"
                    } ${FOCUS_RING}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {chosenSceneLabel ? (
              <p className="mt-3 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-[12px] text-brand">
                已选择场景回应：{chosenSceneLabel}
              </p>
            ) : null}

            <button
              type="button"
              disabled={!action || submitted || finished || submitting}
              onClick={() => void submit()}
              className={`mt-3 min-h-11 w-full rounded-full bg-brand px-4 text-[15px] font-semibold text-[#1a1408] disabled:opacity-50 ${FOCUS_RING}`}
            >
              {submitting
                ? "提交中…"
                : submitted
                  ? "已提交，等待其他玩家"
                  : finished
                    ? "对局已结束"
                    : "提交今日行动"}
            </button>
          </div>
        </aside>
      </div>

      {finished ? (
        <section className="rounded-2xl border border-brand/30 bg-brand/5 p-5">
          <h2 className="text-2xl font-medium text-ink">
            {cancelled
              ? "本局已取消"
              : view.outcome
                ? (ENDING_TITLES[view.outcome.ending] ?? "对局结束")
                : "对局结束"}
          </h2>
          <p className="mt-2 text-[15px] leading-7 text-ink-muted">
            {cancelled
              ? game.outcome?.reason
              : view.outcome?.reason}
          </p>
          {!cancelled && view.outcome ? (
            <>
              <div className="mt-2 space-y-1 text-[15px] leading-7 text-ink-muted">
                {view.outcome.epilogue.map((line, index) => (
                  <p key={`${index}-${line}`}>{line}</p>
                ))}
              </div>
              <div className="mt-3 border-t border-line/60 pt-3">
                <p className="text-[11px] tracking-[0.18em] text-ink-muted">你的后日谈</p>
                <div className="mt-1 space-y-1 text-[14px] leading-6 text-ink">
                  {view.you.personalEpilogue.map((line, index) => (
                    <p key={`${index}-${line}`}>{line}</p>
                  ))}
                </div>
              </div>
              <div className="mt-3 grid gap-1 text-[14px] text-ink-muted sm:grid-cols-2">
                {view.outcome.goals.map((entry) => (
                  <p key={entry.seat}>
                    {playerNames.get(entry.seat) ?? `座位 ${entry.seat + 1}`}：
                    {entry.done ? "秘密目标完成" : "秘密目标未完成"}
                  </p>
                ))}
              </div>
              <p className="mt-3 text-[13px] text-ink-muted">
                最终线索 {view.resources.clues} · 资金 ¥
                {view.resources.funds.toLocaleString("ja-JP")} · 体力{" "}
                {view.resources.stamina} · 情报 {view.resources.intel}
              </p>
              <p className="mt-1 text-[13px] text-ink-muted">
                你的关系：美禄 {view.you.relationships.mira}/5 · 水织{" "}
                {view.you.relationships.mizuori}/5 · 希耶儿{" "}
                {view.you.relationships.shiel}/5
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link
                  href={game.roomCode ? `/rooms/${game.roomCode}` : "/rooms"}
                  className="inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
                >
                  {game.roomCode ? "返回房间，再来一局" : "返回大厅"}
                </Link>
                <Link
                  href="/me"
                  className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-[15px] text-ink-muted hover:text-brand"
                >
                  我的对局
                </Link>
              </div>
              <div className="mt-4">
                <GameFunFeedback
                  gameId={game.gameId}
                  gameType="hinoti-tavern"
                  roomCode={game.roomCode}
                  selfSeat={game.selfSeat}
                  finished={finished}
                  cancelled={cancelled}
                />
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
