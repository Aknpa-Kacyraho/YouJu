"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  acceptRoomSnapshot,
  classifyRoomSseProbe,
  mergeRoomMessages,
  parseRoomReady,
  type RoomSseFailure,
} from "./room-sse-sync";
import {
  connectionIssueMessage,
  connectionPhaseLabel,
  nextConnectionIssue,
  type ConnectionIssue,
  type ConnectionPhase,
} from "./connection-feedback";
import { useNetworkStatus } from "./use-network-status";
import { fetchWrite } from "./write-request";
import { FOCUS_RING } from "@/components/focus-ring";

interface RoomMemberDto {
  id: string;
  userId: string;
  name: string;
  isAnonymous: boolean;
  seat: number;
  joinedAt: string;
  isHost: boolean;
}

interface RoomDto {
  id: string;
  code: string;
  name: string;
  status: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
  maxPlayers: number;
  gameType: string | null;
  gameId: string | null;
  memberCount: number;
  version: number;
  hostId: string | null;
  isHost: boolean;
  isMember: boolean;
  createdAt: string;
  closedAt: string | null;
  members: RoomMemberDto[];
}

interface GameMetaDto {
  id: string;
  name: string;
  description: string;
  modes: string[];
  players: { min: number; max: number };
  estimatedMinutes?: number;
  tags: string[];
}

interface MessageDto {
  id: string;
  userId: string;
  senderName: string;
  body: string;
  createdAt: string;
  deleted: boolean;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
  message?: string;
}

type Connection = "idle" | "connecting" | "online" | "reconnecting" | "closed";

function formatCode(code: string): string {
  const normalized = code.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return normalized.length === 8
    ? `${normalized.slice(0, 4)}-${normalized.slice(4)}`
    : normalized;
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? payload?.message ?? "操作失败，请重试";
}

type QuickGamesResult =
  | { ok: true; games: GameMetaDto[] }
  | { ok: false; unauthenticated?: boolean };

async function requestQuickGames(): Promise<QuickGamesResult> {
  const response = await fetch("/api/games", { cache: "no-store" });
  if (response.status === 401) return { ok: false, unauthenticated: true };
  if (!response.ok) return { ok: false };
  const payload = (await response.json()) as ApiEnvelope<{
    games: GameMetaDto[];
  }>;
  return {
    ok: true,
    games: (payload.data?.games ?? []).filter((game) =>
      game.modes.includes("quick"),
    ),
  };
}

/**
 * 优先保留用户当前选择；若人数不适配，则自动选中第一个可开局的游戏。
 * 2 人房不再默认停在需要 4 人的示例游戏上。
 */
function chooseQuickGame(
  games: readonly GameMetaDto[],
  current: string,
  memberCount: number,
): string {
  const fits = (game: GameMetaDto) =>
    memberCount >= game.players.min && memberCount <= game.players.max;
  const selected = games.find((game) => game.id === current);
  if (selected && fits(selected)) return selected.id;
  const firstFitting = games.find(fits);
  if (firstFitting) return firstFitting.id;
  return selected?.id ?? games[0]?.id ?? "";
}

export function RoomLobby({
  code,
  currentUserId,
}: {
  code: string;
  currentUserId: string;
}) {
  const router = useRouter();
  const [room, setRoom] = useState<RoomDto | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [chatError, setChatError] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [rematching, setRematching] = useState(false);
  const [rematchError, setRematchError] = useState("");
  const [copied, setCopied] = useState(false);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [connectionIssue, setConnectionIssue] =
    useState<ConnectionIssue | null>(null);
  const [uncertainWrite, setUncertainWrite] = useState<string | null>(null);
  const [games, setGames] = useState<GameMetaDto[]>([]);
  const [gamesStatus, setGamesStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [selectedGameType, setSelectedGameType] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const isOnline = useNetworkStatus();
  const writeBlocked = uncertainWrite !== null;
  const canWrite = isOnline && !writeBlocked;

  const sourceRef = useRef<EventSource | null>(null);
  const closedRef = useRef(false);
  const fatalRef = useRef(false);
  const roomVersionRef = useRef<number | null>(null);
  const reconcileRef = useRef<Promise<boolean> | null>(null);
  const connectionIssueRef = useRef<ConnectionIssue | null>(null);

  const refreshRoom = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401) {
          router.push("/enter");
          return false;
        }
        if (response.status === 403 || response.status === 404) {
          roomVersionRef.current = null;
          setRoom(null);
          setError(await readError(response));
          return false;
        }
        setError(await readError(response));
        return false;
      }
      const payload = (await response.json()) as ApiEnvelope<{ room: RoomDto }>;
      const incoming = payload.data?.room;
      if (incoming) {
        // 单调守卫：旧 GET 响应不能覆盖较新的房间状态。
        if (
          roomVersionRef.current !== null &&
          incoming.version < roomVersionRef.current
        ) {
          return true;
        }
        roomVersionRef.current = incoming.version;
        setRoom((current) => acceptRoomSnapshot(current, incoming));
        setError("");
        return true;
      }
      return false;
    } catch {
      setError(
        typeof navigator !== "undefined" && !navigator.onLine
          ? "网络已断开，请恢复后重试。"
          : "网络异常，请稍后重试。",
      );
      return false;
    }
  }, [code, router]);

  const refreshMessages = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/messages?limit=50`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        if (response.status === 401) {
          router.push("/enter");
          return false;
        }
        if (response.status === 403) {
          roomVersionRef.current = null;
          setRoom(null);
          setError("你已不在该房间，或没有访问权限。");
          return false;
        }
        if (response.status === 429) {
          setError("消息刷新过于频繁，请稍后重试。");
        }
        return false;
      }
      const payload = (await response.json()) as ApiEnvelope<{
        messages: MessageDto[];
        nextCursor: string | null;
      }>;
      if (payload.data) {
        setMessages((current) =>
          mergeRoomMessages(current, payload.data?.messages ?? []),
        );
        setNextCursor((current) => current ?? payload.data?.nextCursor ?? null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [code, router]);

  /** onopen/ready/visibilitychange/手动确认共用的对账入口，避免重复 GET。 */
  const reconcileRoom = useCallback((): Promise<boolean> => {
    if (reconcileRef.current) return reconcileRef.current;
    const run = Promise.all([refreshRoom(), refreshMessages()])
      .then(([roomOk, messagesOk]) => roomOk && messagesOk)
      .catch(() => false)
      .finally(() => {
        reconcileRef.current = null;
      });
    reconcileRef.current = run;
    return run;
  }, [refreshRoom, refreshMessages]);

  const classifyRoomAccess = useCallback(async (): Promise<RoomSseFailure> => {
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ room?: { isMember?: boolean } }>
        | null;
      const isMember =
        typeof payload?.data?.room?.isMember === "boolean"
          ? payload.data.room.isMember
          : null;
      return classifyRoomSseProbe(response.status, isMember);
    } catch {
      return "unavailable";
    }
  }, [code]);

  const handleSseFailure = useCallback(
    async (source: EventSource) => {
      if (closedRef.current || fatalRef.current) return;
      // 离线导致的断开不是 Session/权限错误，交给网络恢复流程处理。
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setConnection("reconnecting");
        return;
      }
      fatalRef.current = true;
      source.close();

      const failure = await classifyRoomAccess();
      if (closedRef.current) return;

      if (failure === "unauthenticated") {
        router.push("/enter");
        return;
      }
      if (failure === "forbidden") {
        roomVersionRef.current = null;
        setRoom(null);
        setConnectionIssue((current) =>
          nextConnectionIssue(current, { type: "failure", issue: "forbidden" }),
        );
        setError("你已不在该房间，或没有访问权限。");
        return;
      }
      if (failure === "rate-limited") {
        setConnectionIssue((current) =>
          nextConnectionIssue(current, {
            type: "failure",
            issue: "rate-limited",
          }),
        );
        return;
      }
      setConnectionIssue((current) =>
        nextConnectionIssue(current, {
          type: "failure",
          issue: "unavailable",
        }),
      );
      // 若服务端已经关房但 room.closed 事件丢失，这次对账能把状态补回来。
      void reconcileRoom();
    },
    [classifyRoomAccess, reconcileRoom, router],
  );

  useEffect(() => {
    connectionIssueRef.current = connectionIssue;
  }, [connectionIssue]);

  useEffect(() => {
    let active = true;
    roomVersionRef.current = null;
    fatalRef.current = false;
    connectionIssueRef.current = null;
    void (async () => {
      setLoading(true);
      setRoom(null);
      setMessages([]);
      setNextCursor(null);
      setConnection("connecting");
      setConnectionIssue(null);
      setRematchError("");
      await refreshRoom();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshRoom]);

  useEffect(() => {
    if (!room?.isHost || room.status !== "LOBBY") return;
    let active = true;
    void (async () => {
      setGamesStatus("loading");
      setStartError("");
      try {
        const result = await requestQuickGames();
        if (!active) return;
        if (!result.ok) {
          if (result.unauthenticated) {
            router.push("/enter");
          } else {
            setGamesStatus("error");
          }
          return;
        }
        setGames(result.games);
        setSelectedGameType((current) =>
          chooseQuickGame(result.games, current, room?.memberCount ?? 0),
        );
        setGamesStatus("ready");
      } catch {
        if (active) setGamesStatus("error");
      }
    })();
    return () => {
      active = false;
    };
  }, [room?.isHost, room?.status, room?.memberCount, router]);

  async function retryGames() {
    setGamesStatus("loading");
    setStartError("");
    try {
      const result = await requestQuickGames();
      if (!result.ok) {
        if (result.unauthenticated) {
          router.push("/enter");
        } else {
          setGamesStatus("error");
        }
        return;
      }
      setGames(result.games);
      setSelectedGameType((current) =>
        chooseQuickGame(result.games, current, room?.memberCount ?? 0),
      );
      setGamesStatus("ready");
    } catch {
      // 失败不能伪装成“无游戏”；开始区会显示明确错误与重试。
      setGamesStatus("error");
    }
  }

  useEffect(() => {
    if (!room?.isMember) return;
    const timer = window.setTimeout(() => {
      void refreshMessages();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [room?.isMember, refreshMessages]);

  useEffect(() => {
    // 离线时关闭当前 SSE；恢复网络后重新建连并走 onopen/ready 对账。
    // 已进入 rate-limited/unavailable 的连接问题不自动重开，需手动刷新页面。
    if (
      !isOnline ||
      connectionIssueRef.current !== null ||
      !room?.isMember ||
      room.status === "CLOSED"
    ) {
      return;
    }

    closedRef.current = false;
    fatalRef.current = false;
    const source = new EventSource(
      `/api/rooms/${encodeURIComponent(code)}/stream`,
    );
    sourceRef.current = source;

    const refresh = () => {
      void reconcileRoom();
    };

    source.onopen = () => {
      if (closedRef.current) return;
      setConnection("online");
      setConnectionIssue((current) =>
        nextConnectionIssue(current, { type: "connected" }),
      );
      // 重连后必须重新拉投影，不能只更新连接文案。
      void reconcileRoom();
    };
    source.onerror = () => {
      if (closedRef.current || fatalRef.current) return;
      // EventSource 只有网络错误会自动重连；非 200 会 CLOSED 且不再重连。
      if (source.readyState === EventSource.CLOSED) {
        void handleSseFailure(source);
        return;
      }
      setConnection("reconnecting");
    };
    source.addEventListener("ready", (event) => {
      if (closedRef.current) return;
      setConnection("online");
      setConnectionIssue((current) =>
        nextConnectionIssue(current, { type: "connected" }),
      );

      const ready = parseRoomReady(event.data);
      if (ready?.version !== undefined) {
        roomVersionRef.current =
          roomVersionRef.current === null
            ? ready.version
            : Math.max(roomVersionRef.current, ready.version);
      }

      if (ready?.status === "CLOSED") {
        closedRef.current = true;
        setConnection("closed");
        source.close();
        void reconcileRoom();
        return;
      }
      // 无论版本是否连续都做一次对账；版本守卫会拒绝更旧的响应。
      void reconcileRoom();
    });
    source.addEventListener("room.updated", refresh);
    source.addEventListener("room.chat", refresh);
    source.addEventListener("room.chat.deleted", refresh);
    source.addEventListener("room.closed", () => {
      closedRef.current = true;
      setConnection("closed");
      setConnectionIssue((current) =>
        nextConnectionIssue(current, { type: "closed" }),
      );
      source.close();
      void reconcileRoom();
    });

    return () => {
      closedRef.current = true;
      source.close();
      sourceRef.current = null;
    };
  }, [
    isOnline,
    room?.isMember,
    room?.status,
    code,
    reconcileRoom,
    handleSseFailure,
  ]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void reconcileRoom();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reconcileRoom]);

  async function confirmUncertainWrite() {
    const confirmed = await reconcileRoom();
    if (confirmed) {
      setUncertainWrite(null);
      setChatError("");
    }
  }

  async function join() {
    if (!canWrite) return;
    setJoining(true);
    setError("");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code)}/join`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      await refreshRoom();
    } catch {
      // join 是写操作；网络中断/超时后结果不确定，禁止自动重试。
      setUncertainWrite("加入房间");
    } finally {
      setJoining(false);
    }
  }

  async function leave() {
    if (!canWrite) return;
    setLeaving(true);
    setError("");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code)}/leave`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      router.push("/rooms");
    } catch {
      setUncertainWrite("离开房间");
    } finally {
      setLeaving(false);
    }
  }

  async function kick(member: RoomMemberDto) {
    if (!canWrite || !room?.isHost || kickingId) return;
    if (
      !window.confirm(
        `确定将 ${member.name} 移出房间？对方仍可通过邀请码重新加入。`,
      )
    ) {
      return;
    }
    setKickingId(member.userId);
    setError("");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code)}/kick`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: member.userId }),
        },
      );
      if (!response.ok) {
        setError(await readError(response));
        await refreshRoom();
        return;
      }
      await refreshRoom();
    } catch {
      setUncertainWrite("移出成员");
    } finally {
      setKickingId(null);
    }
  }

  async function close() {
    if (!canWrite) return;
    if (!window.confirm("关闭房间后不能继续聊天或加入，确定关闭？")) return;
    setClosing(true);
    setError("");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code)}/close`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      await refreshRoom();
    } catch {
      setUncertainWrite("关闭房间");
    } finally {
      setClosing(false);
    }
  }

  async function startGame() {
    if (!canWrite || !room || !selectedGame) return;
    setStarting(true);
    setStartError("");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code)}/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gameType: selectedGame.id }),
        },
      );
      if (!response.ok) {
        setStartError(await readError(response));
        await refreshRoom();
        return;
      }
      const payload = (await response.json()) as ApiEnvelope<{
        gameId: string;
      }>;
      if (payload.data?.gameId) {
        router.push(`/games/${payload.data.gameId}`);
      } else {
        await refreshRoom();
      }
    } catch {
      setUncertainWrite("开始游戏");
    } finally {
      setStarting(false);
    }
  }

  async function rematch() {
    if (
      !canWrite ||
      !room ||
      room.status !== "FINISHED" ||
      !room.isHost ||
      rematching
    ) {
      return;
    }
    setRematching(true);
    setRematchError("");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code)}/rematch`,
        { method: "POST" },
      );
      if (!response.ok) {
        setRematchError(await readError(response));
        await refreshRoom();
        return;
      }
      const payload = (await response.json()) as ApiEnvelope<{
        gameId: string;
        roomCode: string;
        roomVersion: number;
      }>;
      const gameId = payload.data?.gameId;
      if (!gameId) {
        setRematchError("开局响应不完整，请刷新确认。");
        await refreshRoom();
        return;
      }
      router.push(`/games/${gameId}`);
    } catch {
      setRematchError("开局结果未知，请刷新确认。");
      await refreshRoom();
    } finally {
      setRematching(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text || !canWrite) return;
    setSending(true);
    setChatError("");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: text }),
        },
      );
      if (!response.ok) {
        setChatError(await readError(response));
        return;
      }
      setBody("");
      await refreshMessages();
    } catch {
      // 消息可能已经写入；保留正文，等待用户刷新确认，不自动重发。
      setUncertainWrite("发送消息");
      setChatError("消息结果未知，请刷新确认后再决定是否重发。");
    } finally {
      setSending(false);
    }
  }

  async function loadOlder() {
    if (!nextCursor) return;
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/messages?limit=50&before=${encodeURIComponent(nextCursor)}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        if (response.status === 401) router.push("/enter");
        else setError("加载更早消息失败，请重试。");
        return;
      }
      const payload = (await response.json()) as ApiEnvelope<{
        messages: MessageDto[];
        nextCursor: string | null;
      }>;
      if (payload.data) {
        setMessages((current) =>
          mergeRoomMessages(current, payload.data?.messages ?? []),
        );
        setNextCursor(payload.data.nextCursor);
      }
    } catch {
      setError("加载更早消息失败，请重试。");
    }
  }

  async function copyCode() {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(formatCode(room.code));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
      setError("复制失败，请手动选择邀请码。");
    }
  }

  if (loading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-5xl items-center justify-center px-6">
        <p className="text-[15px] text-ink-muted">正在进入房间…</p>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <h1 className="text-3xl font-semibold text-ink">房间不可用</h1>
        <p className="mt-3 text-[15px] text-ink-muted">
          {!isOnline
            ? "网络已断开，恢复后请重试。"
            : error || "房间不存在或已关闭"}
        </p>
        <Link
          href="/rooms"
          className="mt-8 rounded-full border border-brand/30 bg-brand/10 px-5 py-2.5 text-[15px] text-brand"
        >
          返回房间入口
        </Link>
      </main>
    );
  }

  const closed = room.status === "CLOSED" || connection === "closed";
  const inGame = !closed && room.status === "IN_GAME";
  const finished = !closed && room.status === "FINISHED";
  const canChat =
    room.isMember &&
    !closed &&
    (room.status === "LOBBY" ||
      room.status === "IN_GAME" ||
      room.status === "FINISHED");
  const canLeave =
    room.isMember &&
    (room.status === "LOBBY" ||
      room.status === "FINISHED" ||
      room.status === "CLOSED");
  const canClose =
    room.isHost && (room.status === "LOBBY" || room.status === "FINISHED");
  const selectedGame =
    games.find((game) => game.id === selectedGameType) ?? games[0];
  const playerCountReady = selectedGame
    ? room.memberCount >= selectedGame.players.min &&
      room.memberCount <= selectedGame.players.max
    : false;
  const playerCountTooMany = selectedGame
    ? room.memberCount > selectedGame.players.max
    : false;
  const canStart =
    room.isHost &&
    !closed &&
    canWrite &&
    room.status === "LOBBY" &&
    Boolean(selectedGame) &&
    playerCountReady &&
    !starting;
  const effectiveConnection: Connection = closed
    ? "closed"
    : room.isMember
      ? connection
      : "idle";
  const connectionPhase: ConnectionPhase = closed
    ? "closed"
    : !isOnline
      ? "offline"
      : (connectionIssue ?? effectiveConnection);
  const connectionLabel = connectionPhaseLabel(connectionPhase);
  const issueMessage = closed ? null : connectionIssueMessage(connectionIssue);
  const showIssueReload =
    connectionIssue === "rate-limited" || connectionIssue === "unavailable";
  const statusLabel = closed
    ? "已关闭"
    : finished
      ? "对局已结束"
      : inGame
        ? "对局中"
        : "等待中";
  const statusClass = closed
    ? "text-danger"
    : finished
      ? "text-ink-muted"
      : inGame
        ? "text-brand"
        : "text-success";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <Link
            href="/rooms"
            className={`inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-brand ${FOCUS_RING}`}
          >
            ← 房间入口
          </Link>
          <h1 className="mt-2 break-words text-3xl font-semibold text-ink">
            {room.name}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span className="font-mono tracking-[0.2em] text-brand">
              {formatCode(room.code)}
            </span>
            <span>·</span>
            <span>
              {room.memberCount}/{room.maxPlayers} 人
            </span>
            <span>·</span>
            <span className={statusClass}>
              {statusLabel}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted">
            {connectionLabel}
          </span>
          {room.isMember ? (
            <button
              type="button"
              onClick={copyCode}
              className={`min-h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted hover:text-brand ${FOCUS_RING}`}
            >
              {copied ? "已复制" : "复制邀请码"}
            </button>
          ) : null}
          {canLeave ? (
            <button
              type="button"
              onClick={leave}
              disabled={leaving || !canWrite}
              className={`min-h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted hover:text-danger ${FOCUS_RING} disabled:opacity-60`}
            >
              {leaving ? "离开中…" : "离开房间"}
            </button>
          ) : null}
          {canClose ? (
            <button
              type="button"
              onClick={close}
              disabled={closing || !canWrite}
              className={`min-h-11 rounded-full border border-danger/40 bg-danger/10 px-4 text-[15px] text-danger ${FOCUS_RING} disabled:opacity-60`}
            >
              {closing ? "关闭中…" : "关闭房间"}
            </button>
          ) : null}
        </div>
      </header>

      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {copied ? "邀请码已复制" : ""}
      </p>

      {!isOnline ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-[15px] text-ink-muted"
        >
          网络已断开。恢复后会自动重新同步；写操作不会自动重试。
        </p>
      ) : null}
      {issueMessage ? (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] text-brand"
        >
          <span>{issueMessage}</span>
          {showIssueReload ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              disabled={!isOnline}
              className={`min-h-11 rounded-full border border-brand/40 px-4 text-[15px] text-brand ${FOCUS_RING} disabled:opacity-60`}
            >
              刷新页面
            </button>
          ) : null}
        </div>
      ) : null}
      {uncertainWrite ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger">
          <span>“{uncertainWrite}”结果未知，请刷新确认后再操作。</span>
          <button
            type="button"
            onClick={() => void confirmUncertainWrite()}
            disabled={!isOnline}
            className={`min-h-11 rounded-full border border-danger/40 px-4 text-[15px] text-danger ${FOCUS_RING} disabled:opacity-60`}
          >
            刷新确认
          </button>
        </div>
      ) : null}
      {error ? (
        <p
          role="alert"
          aria-atomic="true"
          className="mt-4 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          {error}
        </p>
      ) : null}
      {closed ? (
        <p className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-[15px] text-ink-muted">
          房间已关闭，只能查看历史记录。
        </p>
      ) : null}
      {inGame ? (
        <p className="mt-4 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] text-brand">
          对局进行中。房间聊天仍然可用；成员不能加入、离开或关闭房间。
        </p>
      ) : null}
      {finished ? (
        <p className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-[15px] text-ink-muted">
          对局已结束，房间仍保留聊天。房主可以再来一局或关闭房间。
        </p>
      ) : null}

      {!room.isMember ? (
        <section className="mt-8 rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <h2 className="text-2xl font-medium text-ink">加入这个房间？</h2>
          <p className="mt-2 text-[15px] text-ink-muted">
            当前房间 {room.memberCount}/{room.maxPlayers} 人。
          </p>
          {closed ? (
            <p className="mt-5 text-[15px] text-danger">房间已关闭，无法加入。</p>
          ) : inGame ? (
            <p className="mt-5 text-[15px] text-ink-muted">对局进行中，无法加入。</p>
          ) : finished ? (
            <p className="mt-5 text-[15px] text-ink-muted">对局已结束，无法加入。</p>
          ) : (
            <button
              type="button"
              onClick={join}
              disabled={joining || !canWrite}
              className={`mt-6 min-h-11 rounded-full bg-brand px-6 text-[15px] font-medium text-canvas ${FOCUS_RING} disabled:opacity-60`}
            >
              {joining ? "加入中…" : "加入房间"}
            </button>
          )}
        </section>
      ) : (
        <div className="mt-6 grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-[15px] font-medium text-ink">房间聊天</h2>
              {nextCursor ? (
                <button
                  type="button"
                  onClick={loadOlder}
                  className={`inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-brand ${FOCUS_RING}`}
                >
                  加载更早
                </button>
              ) : null}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {messages.length === 0 ? (
                <p className="py-10 text-center text-[15px] text-ink-muted">
                  还没有消息，打个招呼吧。
                </p>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-6 ${
                      message.userId === currentUserId
                        ? "ml-auto bg-brand/15 text-ink"
                        : "bg-surface-raised text-ink"
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-xs text-ink-muted">
                      <span>{message.senderName}</span>
                      <span>
                        {new Intl.DateTimeFormat("zh-CN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(message.createdAt))}
                      </span>
                    </div>
                    {message.deleted ? (
                      <p className="italic text-ink-muted">消息已删除</p>
                    ) : (
                      <p className="whitespace-pre-wrap break-words">{message.body}</p>
                    )}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={send} className="border-t border-line p-3">
              {chatError ? (
                <p role="alert" aria-atomic="true" className="mb-2 text-sm text-danger">
                  {chatError}
                </p>
              ) : null}
              <div className="flex gap-2">
                <input
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  maxLength={500}
                  aria-label="聊天消息"
                  disabled={!canChat || sending || !canWrite}
                  className={`min-h-11 flex-1 rounded-xl border border-line bg-canvas px-3 text-[15px] text-ink focus:border-brand ${FOCUS_RING} disabled:opacity-60`}
                  placeholder={
                    !isOnline
                      ? "网络已断开"
                      : closed
                        ? "房间已关闭"
                        : finished
                          ? "赛后聊两句…"
                          : "发送一条消息…"
                  }
                />
                <button
                  type="submit"
                  disabled={!canChat || sending || !body.trim() || !canWrite}
                  className={`min-h-11 rounded-xl bg-brand px-5 text-[15px] font-medium text-canvas ${FOCUS_RING} disabled:opacity-50`}
                >
                  发送
                </button>
              </div>
            </form>
          </section>

          <aside className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-[15px] font-medium text-ink">成员</h2>
            <ul className="mt-3 space-y-2">
              {room.members.map((member) => (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-raised px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[15px] text-ink">{member.name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {member.isAnonymous ? "游客" : "注册玩家"} · 座位 {member.seat + 1}
                    </p>
                  </div>
                  {member.isHost ? (
                    <span className="shrink-0 rounded-full bg-brand/15 px-2 py-0.5 text-[11px] text-brand">
                      房主
                    </span>
                  ) : null}
                  {room.isHost &&
                  !member.isHost &&
                  (room.status === "LOBBY" || room.status === "FINISHED") ? (
                    <button
                      type="button"
                      onClick={() => void kick(member)}
                      disabled={kickingId !== null || !canWrite}
                      className={`min-h-11 shrink-0 rounded-full border border-danger/30 px-3 text-xs text-danger hover:bg-danger/10 disabled:opacity-50 ${FOCUS_RING}`}
                    >
                      {kickingId === member.userId ? "移出中…" : "移出"}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>

            <div className="mt-5 border-t border-line pt-4">
              {!closed && room.status === "LOBBY" && room.isHost ? (
                <>
                  <h3 className="text-[15px] font-medium text-ink">开始游戏</h3>
                  {gamesStatus === "idle" || gamesStatus === "loading" ? (
                    <p
                      role="status"
                      className="mt-2 text-sm leading-5 text-ink-muted"
                    >
                      正在加载游戏列表…
                    </p>
                  ) : gamesStatus === "error" ? (
                    <div
                      role="alert"
                      aria-atomic="true"
                      className="mt-2 rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-[15px] text-danger"
                    >
                      <p>游戏列表加载失败。</p>
                      <button
                        type="button"
                        onClick={() => void retryGames()}
                        className={`mt-2 min-h-11 rounded-full border border-danger/40 px-4 text-[15px] text-danger ${FOCUS_RING}`}
                      >
                        重试
                      </button>
                    </div>
                  ) : games.length === 0 ? (
                    <p className="mt-2 text-sm leading-5 text-ink-muted">
                      暂无可用的快速游戏。
                    </p>
                  ) : (
                    <>
                      {games.length > 1 ? (
                        <select
                          value={selectedGame?.id ?? ""}
                          onChange={(event) =>
                            setSelectedGameType(event.target.value)
                          }
                          aria-label="选择快速游戏"
                          className={`mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-[15px] text-ink focus:border-brand ${FOCUS_RING}`}
                        >
                          {games.map((game) => (
                            <option key={game.id} value={game.id}>
                              {game.name}
                              {game.tags.includes("demo") ? "（Demo）" : ""}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <p className="mt-2 text-sm leading-5 text-ink-muted">
                        {selectedGame?.name} · 需要 {selectedGame?.players.min}～
                        {selectedGame?.players.max} 人；当前 {room.memberCount} 人。
                        {selectedGame?.tags.includes("demo")
                          ? " 这是引擎验证 Demo，不是完整策略游戏。"
                          : ""}
                      </p>
                      <button
                        type="button"
                        onClick={() => void startGame()}
                        disabled={!canStart}
                        className={`mt-3 min-h-11 w-full rounded-full bg-brand px-4 text-[15px] font-medium text-canvas ${FOCUS_RING} disabled:opacity-50`}
                      >
                        {starting
                          ? "开始中…"
                          : `开始《${selectedGame?.name ?? "游戏"}》`}
                      </button>
                      {!playerCountReady && selectedGame ? (
                        <p className="mt-2 text-sm text-ink-muted">
                          {playerCountTooMany
                            ? `人数超过上限（最多 ${selectedGame.players.max} 人），请减少成员后再开始。`
                            : "还需等待玩家加入，达到人数要求后才能开始。"}
                        </p>
                      ) : null}
                      {startError ? (
                        <p
                          role="alert"
                          aria-atomic="true"
                          className="mt-2 text-sm text-danger"
                        >
                          {startError}
                        </p>
                      ) : null}
                    </>
                  )}
                </>
              ) : null}

              {room.status === "IN_GAME" && room.gameId ? (
                <Link
                  href={`/games/${room.gameId}`}
                  className={`flex min-h-11 items-center justify-center rounded-full bg-brand px-4 text-[15px] font-medium text-canvas ${FOCUS_RING}`}
                >
                  进入对局 →
                </Link>
              ) : null}

              {finished && room.isHost ? (
                <button
                  type="button"
                  onClick={() => void rematch()}
                  disabled={rematching || !canWrite}
                  className={`mb-3 flex min-h-11 w-full items-center justify-center rounded-full bg-brand px-4 text-[15px] font-medium text-canvas ${FOCUS_RING} disabled:opacity-60`}
                >
                  {rematching ? "开局中…" : "再来一局"}
                </button>
              ) : null}

              {finished && !room.isHost ? (
                <p className="mb-3 text-sm leading-5 text-ink-muted">
                  等待房主开新局。
                </p>
              ) : null}

              {rematchError ? (
                <p
                  role="alert"
                  aria-atomic="true"
                  className="mb-3 text-sm leading-5 text-danger"
                >
                  {rematchError}
                </p>
              ) : null}

              {(room.status === "FINISHED" || room.status === "CLOSED") &&
              room.gameId ? (
                <Link
                  href={`/games/${room.gameId}`}
                  className={`flex min-h-11 items-center justify-center rounded-full border border-brand/40 bg-brand/10 px-4 text-[15px] text-brand ${FOCUS_RING}`}
                >
                  查看对局结果 →
                </Link>
              ) : null}

              {room.status === "LOBBY" && !room.isHost ? (
                <p className="text-xs leading-5 text-ink-muted">
                  等待房主开始游戏。
                </p>
              ) : null}
            </div>

            <p className="mt-4 text-xs leading-5 text-ink-muted">
              邀请码：{formatCode(room.code)}
              <br />
              分享给朋友即可加入。
            </p>
          </aside>
        </div>
      )}
    </main>
  );
}
