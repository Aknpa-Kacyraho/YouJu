"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameFunFeedback } from "@/games/shared/GameFunFeedback";
import type { CharacterId } from "../rules/characters";
import type { ReverseView } from "../rules/types";
import { CharacterArt } from "./CharacterArt";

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
  view: ReverseView;
  outcome?: { result?: string; reason?: string } | null;
}

interface NoteDto {
  chapter: number;
  seat: number;
  author: string;
  body: string;
  isMine: boolean;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as ApiEnvelope<unknown> | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

const subscribeNoop = () => () => {};
const getServerSnapshot = () => true;

interface ChapterSelection {
  chapter: number;
  focus: CharacterId | null;
  response: string | null;
  vote: string | null;
}

function dots(value: number, accent: string) {
  return (
    <span className="inline-flex gap-1" aria-label={`关系 ${value} / 5`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className="size-1.5 rounded-full"
          style={{ background: index < value ? accent : "rgba(255,255,255,0.16)" }}
        />
      ))}
    </span>
  );
}

function CharacterPortrait({
  id,
  name,
  accent,
  portrait,
  fullBody,
}: {
  id: CharacterId;
  name: string;
  accent: string;
  portrait: string;
  fullBody?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [useFull, setUseFull] = useState(true);
  const src = useFull && fullBody ? fullBody : portrait;
  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{
        background: `radial-gradient(60% 60% at 50% 35%, ${accent}33, transparent 70%), #121a26`,
      }}
      aria-label={`${name} 立绘`}
    >
      {failed ? (
        <CharacterArt id={id} className="h-full w-full" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className="h-full w-full object-cover"
          style={{ objectPosition: "50% 22%" }}
          onError={() => {
            if (useFull && fullBody) {
              setUseFull(false);
            } else {
              setFailed(true);
            }
          }}
        />
      )}
    </div>
  );
}

export function ReverseTavernBoard({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [game, setGame] = useState<GameDto | null>(null);
  const [error, setError] = useState("");
  const [selection, setSelection] = useState<ChapterSelection>({
    chapter: 0,
    focus: null,
    response: null,
    vote: null,
  });
  const [selected, setSelected] = useState<CharacterId | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [introClosed, setIntroClosed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notes, setNotes] = useState<NoteDto[]>([]);
  const [noteDraft, setNoteDraft] = useState<{ chapter: number; body: string }>({
    chapter: 0,
    body: "",
  });
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteMessage, setNoteMessage] = useState("");

  const view = game?.view;
  const submitted = game?.submittedSeats.includes(game.selfSeat) ?? false;
  const finished = Boolean(game?.finished) || view?.phase === "finished";
  const introKey = `reverse-tavern-intro:${gameId}`;
  const introDismissed = useSyncExternalStore(
    subscribeNoop,
    () => {
      try {
        return window.localStorage.getItem(introKey) === "1";
      } catch {
        return false;
      }
    },
    getServerSnapshot,
  );
  const introOpen = Boolean(view) && !introDismissed && !introClosed;
  const current =
    selection.chapter === (view?.chapter ?? 0)
      ? selection
      : { chapter: view?.chapter ?? 0, focus: null, response: null, vote: null };
  const focus = current.focus;
  const response = current.response;
  const vote = current.vote;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/games/${encodeURIComponent(gameId)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        if (res.status === 401) {
          router.push("/enter");
          return;
        }
        if (res.status === 403 || res.status === 404) {
          setGame(null);
          setError(await readError(res));
          return;
        }
        setError(await readError(res));
        return;
      }
      const payload = (await res.json()) as ApiEnvelope<{ game: GameDto }>;
      if (payload.data?.game) {
        setGame(payload.data.game);
        setError("");
      }
    } catch {
      setError("网络异常，请稍后重试。");
    }
  }, [gameId, router]);

  const refreshNotes = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/notes`,
        { cache: "no-store" },
      );
      if (!response.ok) return;
      const payload = (await response.json()) as ApiEnvelope<{
        notes: NoteDto[];
      }>;
      if (payload.data?.notes) setNotes(payload.data.notes);
    } catch {
      // 留言是增强功能，不阻塞章节。
    }
  }, [gameId]);

  useEffect(() => {
    const kick = setTimeout(() => void refreshNotes(), 0);
    const timer = setInterval(() => void refreshNotes(), 5000);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [refreshNotes, view?.chapter]);

  useEffect(() => {
    const kick = setTimeout(() => void refresh(), 0);
    if (finished) {
      return () => clearTimeout(kick);
    }
    const timer = setInterval(() => void refresh(), 2500);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [refresh, finished]);

  useEffect(() => {
    if (!view?.chapter) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [view?.chapter]);

  function dismissIntro() {
    try {
      window.localStorage.setItem(introKey, "1");
    } catch {
      // 隐私模式下忽略。
    }
    setIntroClosed(true);
  }

  function openScene(id: CharacterId) {
    if (submitted || finished) return;
    setSelected(id);
  }

  function chooseOption(optionId: string) {
    if (!selected) return;
    setSelection({
      chapter: view?.chapter ?? 0,
      focus: selected,
      response: optionId,
      vote: current.vote,
    });
    setSelected(null);
  }

  function chooseVote(optionId: string) {
    setSelection({
      chapter: view?.chapter ?? 0,
      focus: current.focus,
      response: current.response,
      vote: optionId,
    });
  }

  async function submit() {
    if (!view || !focus || !response || !vote || submitted || finished) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/actions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actionId: crypto.randomUUID(),
            type: "chapter",
            payload: { focus, response, vote },
          }),
        },
      );
      if (!res.ok) {
        setError(await readError(res));
        return;
      }
      await refresh();
    } catch {
      setError("提交结果未知，请刷新确认。");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveNote() {
    if (!view) return;
    const current = view.chapter;
    const existing = notes.find(
      (note) => note.chapter === current && note.isMine,
    );
    const body =
      noteDraft.chapter === current ? noteDraft.body : existing?.body ?? "";
    if (body.trim().length < 1) return;
    setNoteSaving(true);
    setNoteMessage("");
    try {
      const response = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: body.trim() }),
        },
      );
      if (!response.ok) {
        setNoteMessage(await readError(response));
        return;
      }
      const payload = (await response.json()) as ApiEnvelope<{
        notes: NoteDto[];
      }>;
      if (payload.data?.notes) setNotes(payload.data.notes);
      setNoteDraft({ chapter: current, body: "" });
      setNoteMessage("留言已保存，房间成员可见。");
    } catch {
      setNoteMessage("留言保存失败，请重试。");
    } finally {
      setNoteSaving(false);
    }
  }

  const playerNames = useMemo(
    () => new Map((game?.players ?? []).map((player) => [player.seat, player.displayName])),
    [game?.players],
  );

  if (!game || !view) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <p className="text-[15px] text-ink-muted">{error || "正在翻开今天的地图…"}</p>
        <Link
          href="/rooms"
          className="mt-8 min-h-11 rounded-full border border-brand/30 bg-brand/10 px-5 text-[15px] leading-[44px] text-brand"
        >
          返回房间
        </Link>
      </main>
    );
  }

  if (view.outcome) {
    const top = [...view.characters].sort(
      (left, right) => right.relationship - left.relationship,
    )[0]!;
    return (
      <main className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-5 px-4 py-5 sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10"
          style={{
            background:
              "radial-gradient(900px 500px at 15% 0%, rgba(214,154,106,0.16), transparent 60%), radial-gradient(800px 500px at 90% 8%, rgba(127,199,189,0.12), transparent 55%), linear-gradient(180deg, #0b1420 0%, #09111b 55%, #060a11 100%)",
          }}
        />
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <Link
            href={game.roomCode ? `/rooms/${game.roomCode}` : "/rooms"}
            className={`inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-brand ${FOCUS_RING}`}
          >
            ← 返回房间
          </Link>
          <p className="text-[11px] tracking-[0.25em] text-brand">REVERSE PAGE TAVERN · 终章</p>
        </header>

        <section className="rounded-3xl border border-brand/30 bg-surface/80 p-5 shadow-2xl sm:p-7">
          <p className="text-[11px] tracking-[0.24em] text-brand">第一卷序章 · 终幕</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink sm:text-4xl">
            {view.outcome.title}
          </h1>
          <div className="mt-4 space-y-2 text-[15px] leading-7 text-ink-muted">
            {view.outcome.summary.map((line, index) => (
              <p key={`${index}-${line}`}>{line}</p>
            ))}
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {view.characters.map((character) => (
              <article
                key={character.id}
                className={`overflow-hidden rounded-2xl border bg-surface-raised ${
                  character.id === top.id && top.relationship > 0
                    ? "border-brand/60"
                    : "border-line"
                }`}
              >
                <div className="relative h-44">
                  <CharacterPortrait
                    id={character.id}
                    name={character.name}
                    accent={character.accent}
                    portrait={character.portrait}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-surface via-transparent to-transparent" />
                </div>
                <div className="p-3">
                  <p className="text-[15px] font-medium text-ink">{character.name}</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{character.role}</p>
                  <p className="mt-2 flex items-center gap-2 text-[11px] text-brand">
                    关系 {dots(character.relationship, character.accent)}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-brand/25 bg-brand/5 p-4">
            <p className="text-[11px] tracking-[0.18em] text-brand">你的后日谈</p>
            <div className="mt-2 space-y-1 text-[14px] leading-6 text-ink">
              {view.outcome.personal.map((line, index) => (
                <p key={`${index}-${line}`}>{line}</p>
              ))}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href={game.roomCode ? `/rooms/${game.roomCode}` : "/rooms"}
              className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-[15px] font-medium text-surface hover:bg-brand/85"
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

          <div className="mt-5 border-t border-line/60 pt-4">
            <GameFunFeedback
              gameId={game.gameId}
              gameType="reverse-tavern"
              roomCode={game.roomCode}
              selfSeat={game.selfSeat}
              finished
              cancelled={false}
            />
          </div>
        </section>
      </main>
    );
  }

  const selectedScene = selected
    ? view.chapterContent.privateScenes[selected]
    : null;
  const selectedCharacter = selected
    ? view.characters.find((character) => character.id === selected) ?? null
    : null;
  const selectedMemory = selected
    ? view.you.characterMemories[selected].at(-1) ?? null
    : null;
  const chosenScene = focus ? view.chapterContent.privateScenes[focus] : null;
  const chosenLabel = chosenScene?.options.find((option) => option.id === response)?.label;
  const currentNotes = notes.filter((note) => note.chapter === view.chapter);
  const myNote = currentNotes.find((note) => note.isMine);
  const noteValue =
    noteDraft.chapter === view.chapter ? noteDraft.body : myNote?.body ?? "";

  return (
    <main className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(900px 500px at 15% 0%, rgba(214,154,106,0.14), transparent 60%), radial-gradient(800px 500px at 88% 6%, rgba(127,199,189,0.12), transparent 55%), linear-gradient(180deg, #0b1420 0%, #09111b 55%, #060a11 100%)",
        }}
      />

      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <Link
            href={game.roomCode ? `/rooms/${game.roomCode}` : "/rooms"}
            className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-brand"
          >
            ← 返回房间
          </Link>
          <p className="mt-2 text-xs tracking-[0.25em] text-brand">REVERSE PAGE TAVERN</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink">逆页酒馆</h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            第 {view.chapter} / {view.totalChapters} 章 ·{" "}
            {submitted ? "已提交，等待其他人" : "阅读本章，选择今晚和谁谈谈"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="#chapter-choices"
            className={`min-h-11 rounded-full border border-brand/30 bg-brand/10 px-4 text-[14px] text-brand sm:hidden ${FOCUS_RING}`}
          >
            跳到今晚的选择
          </a>
          <button
            type="button"
            onClick={() => setArchiveOpen(true)}
            className={`min-h-11 rounded-full border border-line px-4 text-[14px] text-ink-muted hover:text-brand ${FOCUS_RING}`}
          >
            档案
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            className={`min-h-11 rounded-full border border-line px-4 text-[14px] text-ink-muted hover:text-brand ${FOCUS_RING}`}
          >
            刷新
          </button>
        </div>
      </header>

      {error ? (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <article className="rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-line/60 pb-3">
            <div>
              <p className="text-[11px] tracking-[0.22em] text-brand">
                {view.chapterContent.eyebrow}
              </p>
              <h2 className="mt-1 font-display text-3xl font-semibold text-ink">
                {view.chapterContent.title}
              </h2>
            </div>
            <span className="text-[11px] text-ink-muted">
              第 {view.chapter} / {view.totalChapters} 章
            </span>
          </div>

          <figure className="mt-4 overflow-hidden rounded-xl border border-line/70 bg-canvas">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={view.chapterContent.image}
              alt={`${view.chapterContent.title} 场景插图`}
              className="aspect-[16/9] w-full object-cover"
              loading="lazy"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          </figure>

          <details className="mt-3 rounded-xl border border-line/60 bg-surface-raised px-3 py-2">
            <summary className="cursor-pointer text-[12px] text-ink-muted">
              前情提要 · 给没看过前文的人
            </summary>
            <div className="mt-2 space-y-1 text-[12px] leading-5 text-ink-muted">
              {view.chapterContent.recap.map((line, index) => (
                <p key={`${index}-${line}`}>{line}</p>
              ))}
            </div>
          </details>

          {view.shared.lastResult ? (
            <div className="mt-3 rounded-xl border border-brand/25 bg-brand/5 px-3 py-2">
              <p className="text-[10px] tracking-[0.16em] text-brand">
                昨天你们的选择
                {view.shared.lastWinnerLabel
                  ? ` · ${view.shared.lastWinnerLabel}`
                  : ""}
              </p>
              {view.shared.lastResult.map((line, index) => (
                <p key={`${index}-${line}`} className="mt-1 text-[12px] leading-5 text-ink-muted">
                  {line}
                </p>
              ))}
            </div>
          ) : null}

          <div className="mt-4 space-y-3 text-[15px] leading-7 text-ink">
            {view.chapterContent.publicText.map((line, index) => (
              <p key={`${index}-${line}`}>{line}</p>
            ))}
          </div>

          <div className="mt-5 border-l-2 border-brand/40 pl-4">
            {view.chapterContent.hook.map((line, index) => (
              <p key={`${index}-${line}`} className="text-[14px] leading-6 text-ink-muted">
                {line}
              </p>
            ))}
          </div>

          <div id="chapter-choices" className="mt-6 rounded-2xl border border-line bg-surface-raised p-4">
            <p className="text-[11px] tracking-[0.18em] text-brand">今日公共选择</p>
            <h3 className="mt-1 text-[16px] font-medium text-ink">
              {view.chapterContent.publicChoice.question}
            </h3>
            <div className="mt-3 grid gap-2">
              {view.chapterContent.publicChoice.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={submitted}
                  aria-pressed={vote === option.id}
                  onClick={() => chooseVote(option.id)}
                  className={`min-h-11 rounded-xl border px-4 py-3 text-left transition-colors disabled:opacity-60 ${
                    vote === option.id
                      ? "border-brand/60 bg-brand/10"
                      : "border-line hover:border-brand/30"
                  } ${FOCUS_RING}`}
                >
                  <span className="block text-[14px] font-medium text-ink">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-ink-muted">
                    {option.hint}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-muted">
              全员提交后按多数决定；平票按本章的保守优先级处理。
            </p>
          </div>
        </article>

        <aside className="flex flex-col gap-4">
          <section className="rounded-2xl border border-line bg-surface p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">今晚和谁谈谈</h2>
              <span className="text-[11px] text-ink-muted">选 1 人</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {view.characters.map((character) => (
                <button
                  key={character.id}
                  type="button"
                  disabled={submitted}
                  onClick={() => openScene(character.id)}
                  className={`overflow-hidden rounded-xl border text-left transition-colors disabled:opacity-60 ${
                    focus === character.id
                      ? "border-brand/60 bg-brand/10"
                      : "border-line hover:border-brand/30"
                  } ${FOCUS_RING}`}
                >
                  <div className="relative h-36">
                    <CharacterPortrait
                      id={character.id}
                      name={character.name}
                      accent={character.accent}
                      portrait={character.portrait}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-surface via-transparent to-transparent" />
                  </div>
                  <div className="p-2">
                    <p className="text-[13px] font-medium text-ink">{character.name}</p>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-ink-muted">
                      {character.role}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-[10px] text-brand">
                      关系 {dots(character.relationship, character.accent)}
                    </p>
                    {view.you.characterMemories[character.id].length > 0 ? (
                      <p className="mt-1 text-[10px] text-ink-muted">
                        她记得 {view.you.characterMemories[character.id].length} 件事
                      </p>
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
            {chosenLabel ? (
              <p className="mt-3 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-[12px] text-brand">
                今晚：{view.characters.find((entry) => entry.id === focus)?.name} ·{" "}
                {chosenLabel}
              </p>
            ) : null}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">你的记忆</h2>
              <span className="text-[11px] text-ink-muted">仅你可见</span>
            </div>
            <p className="mt-2 text-[13px] leading-6 text-ink-muted">
              {view.you.memoryEcho ?? "你还没有和她们单独说过话。今晚可以选一个人。"}
            </p>
            {view.you.clues.length > 0 ? (
              <div className="mt-3 border-t border-line/60 pt-3">
                <p className="text-[10px] tracking-[0.16em] text-ink-muted">私人线索</p>
                <div className="mt-1 space-y-1 text-[12px] leading-5 text-ink">
                  {view.you.clues.slice(-3).map((line, index) => (
                    <p key={`${index}-${line}`}>· {line}</p>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">今日房间留言</h2>
              <span className="text-[11px] text-ink-muted">房间成员可见</span>
            </div>
            <div className="mt-2 space-y-2">
              {currentNotes.length === 0 ? (
                <p className="text-[13px] text-ink-muted">
                  还没有人留言。猜一猜其他人昨晚遇到了什么。
                </p>
              ) : (
                currentNotes.map((note) => (
                  <div
                    key={note.seat}
                    className="rounded-lg border border-line/60 bg-surface-raised px-3 py-2"
                  >
                    <p className="text-[11px] text-brand">
                      {note.author}
                      {note.isMine ? " · 你" : ""}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-[13px] leading-5 text-ink">
                      {note.body}
                    </p>
                  </div>
                ))
              )}
            </div>
            <textarea
              value={noteValue}
              onChange={(event) =>
                setNoteDraft({
                  chapter: view.chapter,
                  body: event.target.value,
                })
              }
              maxLength={100}
              rows={3}
              className="mt-3 w-full rounded-xl border border-line bg-surface-raised px-3 py-2 text-[13px] leading-6 text-ink outline-none focus:border-brand/60"
              placeholder="写下你的猜测、感想，或想对其他玩家说的话。最多 100 字。"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[10px] text-ink-muted">{noteValue.length} / 100</span>
              <button
                type="button"
                disabled={noteSaving || noteValue.trim().length === 0}
                onClick={() => void saveNote()}
                className={`min-h-11 rounded-full border border-brand/40 bg-brand/10 px-4 text-[13px] text-brand disabled:opacity-50 ${FOCUS_RING}`}
              >
                {noteSaving ? "保存中…" : myNote ? "更新留言" : "留下留言"}
              </button>
            </div>
            {noteMessage ? (
              <p className="mt-2 text-[11px] text-ink-muted">{noteMessage}</p>
            ) : null}
          </section>

          <section className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-ink">提交</h2>
              <span className="text-[11px] text-ink-muted">
                {submitted ? "等待中" : "全员提交后进入下一章"}
              </span>
            </div>
            <div className="mt-2 space-y-1 text-[12px] text-ink-muted">
              <p>私人场景：{focus ? "已选择" : "未选择"}</p>
              <p>公共立场：{vote ? "已选择" : "未选择"}</p>
            </div>
            <button
              type="button"
              disabled={!focus || !response || !vote || submitted || submitting}
              onClick={() => void submit()}
              className={`mt-3 min-h-11 w-full rounded-full bg-brand px-4 text-[15px] font-semibold text-[#1a1408] disabled:opacity-50 ${FOCUS_RING}`}
            >
              {submitting
                ? "提交中…"
                : submitted
                  ? "已提交，等待其他人"
                  : "提交今晚的选择"}
            </button>
            {submitted ? (
              <p className="mt-2 text-[11px] text-ink-muted">
                已提交：{" "}
                {game.submittedSeats
                  .map((seat) => playerNames.get(seat) ?? `座位 ${seat + 1}`)
                  .join("、")}
              </p>
            ) : null}
          </section>
        </aside>
      </div>

      {introOpen ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reverse-intro-title"
        >
          <div className="mx-auto flex min-h-full max-w-3xl items-center">
            <section className="w-full rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:p-7">
              <p className="text-[11px] tracking-[0.24em] text-brand">雾栖市 · 旧城区</p>
              <h2 id="reverse-intro-title" className="mt-2 font-display text-3xl font-semibold text-ink">
                逆页酒馆
              </h2>
              <p className="mt-3 text-[15px] leading-7 text-ink-muted">
                你是雾栖市立空间学院的临时外勤调查员。今晚起，你暂住在旧城区的逆页酒馆——
                一间兼营住宿、餐食和地图保管的私人据点。
              </p>
              <p className="mt-2 text-[15px] leading-7 text-ink-muted">
                城市官方地图会定期少掉一条路。被删掉的路，有时会在逆页层里重新出现。
                今晚，登记柜里多了一把十三号房间的钥匙。
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {view.characters.map((character) => (
                  <div key={character.id} className="overflow-hidden rounded-xl border border-line">
                    <div className="h-32">
                      <CharacterPortrait
                        id={character.id}
                        name={character.name}
                        accent={character.accent}
                        portrait={character.portrait}
                      />
                    </div>
                    <p className="p-2 text-[12px] font-medium text-ink">{character.name}</p>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={dismissIntro}
                  className={`min-h-11 rounded-full px-4 text-[14px] text-ink-muted hover:text-ink ${FOCUS_RING}`}
                >
                  跳过
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={dismissIntro}
                  className={`min-h-11 rounded-full bg-brand px-5 text-[15px] font-medium text-surface hover:bg-brand/85 ${FOCUS_RING}`}
                >
                  进入酒馆
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {selected && selectedScene && selectedCharacter ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reverse-scene-title"
        >
          <div className="mx-auto flex min-h-full max-w-4xl items-center">
            <section className="grid w-full overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
              <div className="relative h-64 md:h-auto md:min-h-[460px]">
                <CharacterPortrait
                  key={selectedCharacter.id}
                  id={selectedCharacter.id}
                  name={selectedCharacter.name}
                  accent={selectedCharacter.accent}
                  portrait={selectedCharacter.portrait}
                  fullBody={selectedCharacter.fullBody}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-surface via-surface/20 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5">
                  <h2 id="reverse-scene-title" className="font-display text-2xl font-semibold text-ink">
                    {selectedCharacter.name}
                  </h2>
                  <p className="mt-1 text-[11px] text-ink-muted">{selectedCharacter.role}</p>
                </div>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-[11px] tracking-[0.2em] text-brand">
                  私人场景 · {selectedScene.title}
                </p>
                {selectedScene.callback ? (
                  <div className="mt-3 rounded-lg border border-brand/25 bg-brand/5 px-3 py-2 text-[12px] leading-5 text-brand">
                    <p className="text-[10px] tracking-[0.16em] text-ink-muted">
                      她先提起了上次的事
                    </p>
                    <p className="mt-1 whitespace-pre-line">{selectedScene.callback}</p>
                  </div>
                ) : selectedMemory ? (
                  <div className="mt-3 rounded-lg border border-brand/25 bg-brand/5 px-3 py-2 text-[12px] leading-5 text-brand">
                    <p>她先提起了上次的事：{selectedMemory.memory}</p>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      第 {selectedMemory.chapter} 章 · 你选择了{selectedMemory.choice}
                    </p>
                  </div>
                ) : null}
                <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-ink">{selectedScene.intro}</p>
                <div className="mt-4 grid gap-2">
                  {selectedScene.options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => chooseOption(option.id)}
                      className={`min-h-11 rounded-xl border border-line px-4 py-3 text-left hover:border-brand/50 hover:bg-brand/5 ${FOCUS_RING}`}
                    >
                      <span className="block text-[14px] font-medium text-ink">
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
                  onClick={() => setSelected(null)}
                  className={`mt-3 min-h-11 rounded-full px-4 text-[14px] text-ink-muted hover:text-ink ${FOCUS_RING}`}
                >
                  先不打扰她
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : null}

      {archiveOpen ? (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reverse-archive-title"
        >
          <div className="mx-auto flex min-h-full max-w-3xl items-center">
            <section className="w-full rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:p-7">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] tracking-[0.22em] text-brand">你的档案</p>
                  <h2 id="reverse-archive-title" className="mt-1 font-display text-2xl font-semibold text-ink">
                    {view.ocName}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setArchiveOpen(false)}
                  className={`min-h-11 rounded-full border border-line px-4 text-[14px] text-ink-muted ${FOCUS_RING}`}
                >
                  关闭
                </button>
              </div>
              <div className="mt-4 space-y-4">
                <div>
                  <p className="text-[11px] tracking-[0.16em] text-ink-muted">公共章节</p>
                  <div className="mt-1 space-y-2 text-[13px] leading-6 text-ink">
                    {view.shared.publicLog.length === 0 ? (
                      <p className="text-ink-muted">还没有结算记录。</p>
                    ) : (
                      view.shared.publicLog.map((entry) => (
                        <div key={entry.chapter} className="border-b border-line/40 pb-2">
                          <p className="font-medium">
                            第 {entry.chapter} 章 · {entry.title}
                          </p>
                          <p className="text-ink-muted">{entry.result}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] tracking-[0.16em] text-ink-muted">你的私人记忆</p>
                  <div className="mt-1 max-h-56 space-y-1 overflow-auto text-[13px] leading-6 text-ink-muted">
                    {view.you.memories.length === 0 ? (
                      <p>还没有私人记忆。</p>
                    ) : (
                      view.you.memories.map((line, index) => (
                        <p key={`${index}-${line}`}>· {line}</p>
                      ))
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] tracking-[0.16em] text-ink-muted">私人线索</p>
                  <div className="mt-1 space-y-1 text-[13px] leading-6 text-ink-muted">
                    {view.you.clues.length === 0 ? (
                      <p>还没有私人线索。</p>
                    ) : (
                      view.you.clues.map((line, index) => (
                        <p key={`${index}-${line}`}>· {line}</p>
                      ))
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] tracking-[0.16em] text-ink-muted">你的关系</p>
                  <div className="mt-1 grid gap-1 text-[13px] text-ink-muted sm:grid-cols-2">
                    {view.characters.map((character) => (
                      <p key={character.id}>
                        {character.name}：{character.relationship} / 5
                      </p>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] tracking-[0.16em] text-ink-muted">她记得的事</p>
                  <div className="mt-1 space-y-3 text-[13px] leading-6 text-ink-muted">
                    {view.characters.map((character) => {
                      const memories = view.you.characterMemories[character.id];
                      if (memories.length === 0) return null;
                      return (
                        <div key={character.id}>
                          <p className="text-ink">{character.name}</p>
                          {memories.map((memory) => (
                            <p key={`${memory.chapter}-${memory.scene}`}>
                              第 {memory.chapter} 章 · {memory.scene} · {memory.choice}
                            </p>
                          ))}
                        </div>
                      );
                    })}
                    {Object.values(view.you.characterMemories).every(
                      (entries) => entries.length === 0,
                    ) ? (
                      <p>还没有人记住你的事。</p>
                    ) : null}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] tracking-[0.16em] text-ink-muted">房间留言</p>
                  <div className="mt-1 space-y-2 text-[13px] leading-5 text-ink-muted">
                    {view.shared.notes.length === 0 ? (
                      <p>还没有人留言。</p>
                    ) : (
                      view.shared.notes.map((note) => (
                        <div
                          key={`${note.chapter}-${note.seat}`}
                          className="border-b border-line/40 pb-2"
                        >
                          <p className="text-brand">
                            第 {note.chapter} 章 · {note.author}
                          </p>
                          <p className="whitespace-pre-line text-ink">{note.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </main>
  );
}
