"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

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
  status: "LOBBY" | "CLOSED";
  maxPlayers: number;
  memberCount: number;
  version: number;
  hostId: string | null;
  isHost: boolean;
  isMember: boolean;
  createdAt: string;
  closedAt: string | null;
  members: RoomMemberDto[];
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

function mergeMessages(current: MessageDto[], incoming: MessageDto[]): MessageDto[] {
  const byId = new Map<string, MessageDto>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((left, right) => {
    const byTime = new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
    return byTime !== 0 ? byTime : left.id.localeCompare(right.id);
  });
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? payload?.message ?? "操作失败，请重试";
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
  const [copied, setCopied] = useState(false);
  const [connection, setConnection] = useState<Connection>("connecting");

  const sourceRef = useRef<EventSource | null>(null);
  const closedRef = useRef(false);

  const refreshRoom = useCallback(async () => {
    const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      setError(await readError(response));
      return;
    }
    const payload = (await response.json()) as ApiEnvelope<{ room: RoomDto }>;
    if (payload.data?.room) {
      setRoom(payload.data.room);
      setError("");
    }
  }, [code, router]);

  const refreshMessages = useCallback(async () => {
    const response = await fetch(
      `/api/rooms/${encodeURIComponent(code)}/messages?limit=50`,
      { cache: "no-store" },
    );
    if (!response.ok) return;
    const payload = (await response.json()) as ApiEnvelope<{
      messages: MessageDto[];
      nextCursor: string | null;
    }>;
    if (payload.data) {
      setMessages((current) =>
        mergeMessages(current, payload.data?.messages ?? []),
      );
      setNextCursor((current) => current ?? payload.data?.nextCursor ?? null);
    }
  }, [code]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      await refreshRoom();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshRoom]);

  useEffect(() => {
    if (!room?.isMember) return;
    const timer = window.setTimeout(() => {
      void refreshMessages();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [room?.isMember, refreshMessages]);

  useEffect(() => {
    if (!room?.isMember || room.status === "CLOSED") {
      return;
    }

    closedRef.current = false;
    const source = new EventSource(
      `/api/rooms/${encodeURIComponent(code)}/stream`,
    );
    sourceRef.current = source;

    const refresh = () => {
      void refreshRoom();
      void refreshMessages();
    };

    source.onopen = () => {
      if (!closedRef.current) setConnection("online");
    };
    source.onerror = () => {
      if (!closedRef.current) setConnection("reconnecting");
    };
    source.addEventListener("ready", () => {
      if (!closedRef.current) setConnection("online");
    });
    source.addEventListener("room.updated", refresh);
    source.addEventListener("room.chat", refresh);
    source.addEventListener("room.chat.deleted", refresh);
    source.addEventListener("room.closed", () => {
      closedRef.current = true;
      setConnection("closed");
      source.close();
      void refreshRoom();
    });

    return () => {
      closedRef.current = true;
      source.close();
      sourceRef.current = null;
    };
  }, [room?.isMember, room?.status, code, refreshRoom, refreshMessages]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshRoom();
        void refreshMessages();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshRoom, refreshMessages]);

  async function join() {
    setJoining(true);
    setError("");
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/join`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      await refreshRoom();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setJoining(false);
    }
  }

  async function leave() {
    setLeaving(true);
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/leave`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      router.push("/rooms");
    } finally {
      setLeaving(false);
    }
  }

  async function close() {
    if (!window.confirm("关闭房间后不能继续聊天或加入，确定关闭？")) return;
    setClosing(true);
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/close`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      await refreshRoom();
    } finally {
      setClosing(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text) return;
    setSending(true);
    setChatError("");
    try {
      const response = await fetch(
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
      setChatError("网络异常，消息未发送");
    } finally {
      setSending(false);
    }
  }

  async function loadOlder() {
    if (!nextCursor) return;
    const response = await fetch(
      `/api/rooms/${encodeURIComponent(code)}/messages?limit=50&before=${encodeURIComponent(nextCursor)}`,
      { cache: "no-store" },
    );
    if (!response.ok) return;
    const payload = (await response.json()) as ApiEnvelope<{
      messages: MessageDto[];
      nextCursor: string | null;
    }>;
    if (payload.data) {
      setMessages((current) => mergeMessages(current, payload.data?.messages ?? []));
      setNextCursor(payload.data.nextCursor);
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
    }
  }

  if (loading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-5xl items-center justify-center px-6">
        <p className="text-sm text-ink-muted">正在进入房间…</p>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <h1 className="font-display text-3xl text-ink">房间不可用</h1>
        <p className="mt-3 text-sm text-ink-muted">{error || "房间不存在或已关闭"}</p>
        <Link
          href="/rooms"
          className="mt-8 rounded-full border border-brand/30 bg-brand/10 px-5 py-2.5 text-sm text-brand"
        >
          返回房间入口
        </Link>
      </main>
    );
  }

  const closed = room.status === "CLOSED";
  const canChat = room.isMember && !closed;
  const effectiveConnection: Connection = closed
    ? "closed"
    : room.isMember
      ? connection
      : "idle";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div>
          <Link href="/rooms" className="text-xs text-ink-muted hover:text-brand">
            ← 房间入口
          </Link>
          <h1 className="mt-2 font-display text-3xl text-ink">{room.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span className="font-mono tracking-[0.2em] text-brand">
              {formatCode(room.code)}
            </span>
            <span>·</span>
            <span>
              {room.memberCount}/{room.maxPlayers} 人
            </span>
            <span>·</span>
            <span className={closed ? "text-danger" : "text-success"}>
              {closed ? "已关闭" : "等待中"}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted">
            {effectiveConnection === "online"
              ? "实时已连接"
              : effectiveConnection === "reconnecting"
                ? "重连中…"
                : effectiveConnection === "closed"
                  ? "已结束"
                  : effectiveConnection === "idle"
                    ? "未加入"
                    : "连接中…"}
          </span>
          {room.isMember ? (
            <button
              type="button"
              onClick={copyCode}
              className="min-h-10 rounded-full border border-line px-4 text-sm text-ink-muted hover:text-brand"
            >
              {copied ? "已复制" : "复制邀请码"}
            </button>
          ) : null}
          {room.isMember ? (
            <button
              type="button"
              onClick={leave}
              disabled={leaving}
              className="min-h-10 rounded-full border border-line px-4 text-sm text-ink-muted hover:text-danger disabled:opacity-60"
            >
              {leaving ? "离开中…" : "离开房间"}
            </button>
          ) : null}
          {room.isHost && !closed ? (
            <button
              type="button"
              onClick={close}
              disabled={closing}
              className="min-h-10 rounded-full border border-danger/40 bg-danger/10 px-4 text-sm text-danger disabled:opacity-60"
            >
              {closing ? "关闭中…" : "关闭房间"}
            </button>
          ) : null}
        </div>
      </header>

      {error ? (
        <p className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {closed ? (
        <p className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
          房间已关闭，只能查看历史记录。
        </p>
      ) : null}

      {!room.isMember ? (
        <section className="mt-8 rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <h2 className="font-display text-2xl text-ink">加入这个房间？</h2>
          <p className="mt-2 text-sm text-ink-muted">
            当前房间 {room.memberCount}/{room.maxPlayers} 人。
          </p>
          {closed ? (
            <p className="mt-5 text-sm text-danger">房间已关闭，无法加入。</p>
          ) : (
            <button
              type="button"
              onClick={join}
              disabled={joining}
              className="mt-6 min-h-11 rounded-full bg-brand px-6 text-sm font-medium text-canvas disabled:opacity-60"
            >
              {joining ? "加入中…" : "加入房间"}
            </button>
          )}
        </section>
      ) : (
        <div className="mt-6 grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-medium text-ink">房间聊天</h2>
              {nextCursor ? (
                <button
                  type="button"
                  onClick={loadOlder}
                  className="text-xs text-ink-muted hover:text-brand"
                >
                  加载更早
                </button>
              ) : null}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {messages.length === 0 ? (
                <p className="py-10 text-center text-sm text-ink-muted">
                  还没有消息，打个招呼吧。
                </p>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 ${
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
                <p className="mb-2 text-xs text-danger">{chatError}</p>
              ) : null}
              <div className="flex gap-2">
                <input
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  maxLength={500}
                  disabled={!canChat || sending}
                  className="min-h-11 flex-1 rounded-xl border border-line bg-canvas px-3 text-sm text-ink outline-none focus:border-brand disabled:opacity-60"
                  placeholder={closed ? "房间已关闭" : "发送一条消息…"}
                />
                <button
                  type="submit"
                  disabled={!canChat || sending || !body.trim()}
                  className="min-h-11 rounded-xl bg-brand px-5 text-sm font-medium text-canvas disabled:opacity-50"
                >
                  发送
                </button>
              </div>
            </form>
          </section>

          <aside className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-sm font-medium text-ink">成员</h2>
            <ul className="mt-3 space-y-2">
              {room.members.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-surface-raised px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">{member.name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {member.isAnonymous ? "游客" : "注册玩家"} · 座位 {member.seat + 1}
                    </p>
                  </div>
                  {member.isHost ? (
                    <span className="shrink-0 rounded-full bg-brand/15 px-2 py-0.5 text-[11px] text-brand">
                      房主
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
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
