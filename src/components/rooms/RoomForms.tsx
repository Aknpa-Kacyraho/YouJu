"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fetchWrite } from "./write-request";
import { useNetworkStatus } from "./use-network-status";
import { FOCUS_RING } from "@/components/focus-ring";

const COLOR_TRANSITION =
  "transition-[color,background-color,border-color,text-decoration-color,fill,stroke]";

const QUICK_START_NAME = "快速开局";
const QUICK_START_MAX_PLAYERS = 6;

interface RoomResponse {
  ok: boolean;
  data?: { room: { code: string } };
  error?: { message?: string };
  message?: string;
}

export function RoomForms({ displayName }: { displayName: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<
    "create" | "join" | "quick" | "practice" | null
  >(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const isOnline = useNetworkStatus();

  async function readError(response: Response): Promise<string> {
    const payload = (await response.json().catch(() => null)) as RoomResponse | null;
    return payload?.error?.message ?? payload?.message ?? "操作失败，请重试";
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!isOnline) return;
    setError("");
    setPending("create");
    try {
      const response = await fetchWrite("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, maxPlayers }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const payload = (await response.json()) as RoomResponse;
      const roomCode = payload.data?.room.code;
      if (!roomCode) {
        setError("房间创建响应不完整");
        return;
      }
      router.push(`/rooms/${roomCode}`);
    } catch {
      setError("创建结果未知，请刷新页面确认后再试。");
    } finally {
      setPending(null);
    }
  }

  async function quickStart() {
    if (!isOnline || pending !== null) return;
    setError("");
    setPending("quick");
    try {
      const response = await fetchWrite("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: QUICK_START_NAME,
          maxPlayers: QUICK_START_MAX_PLAYERS,
        }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const payload = (await response.json()) as RoomResponse;
      const roomCode = payload.data?.room.code;
      if (!roomCode) {
        setError("快速开局响应不完整，请重试。");
        return;
      }
      router.push(`/rooms/${roomCode}`);
    } catch {
      setError("快速开局结果未知，请刷新页面确认后再试。");
    } finally {
      setPending(null);
    }
  }

  async function practice() {
    if (!isOnline || pending !== null) return;
    setError("");
    setPending("practice");
    try {
      const response = await fetchWrite("/api/practice/auction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const payload = (await response.json()) as {
        data?: { gameId?: string };
      };
      const gameId = payload.data?.gameId;
      if (!gameId) {
        setError("练习局响应不完整，请重试。");
        return;
      }
      router.push(`/games/${gameId}`);
    } catch {
      setError("练习局创建结果未知，请刷新页面确认后再试。");
    } finally {
      setPending(null);
    }
  }

  async function join(event: FormEvent) {    event.preventDefault();
    if (!isOnline) return;
    setError("");
    setPending("join");
    try {
      const response = await fetchWrite(
        `/api/rooms/${encodeURIComponent(code.trim())}/join`,
        { method: "POST" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const payload = (await response.json()) as RoomResponse;
      const roomCode = payload.data?.room.code;
      if (!roomCode) {
        setError("加入房间响应不完整");
        return;
      }
      router.push(`/rooms/${roomCode}`);
    } catch {
      setError("加入结果未知，请刷新页面确认后再试。");
    } finally {
      setPending(null);
    }
  }

  async function logout() {
    if (loggingOut || !isOnline) return;
    setLoggingOut(true);
    setError("");
    try {
      const response = await fetchWrite("/api/auth/sign-out", {
        method: "POST",
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      router.push("/enter");
      router.refresh();
    } catch {
      setError("登出结果未知，请刷新页面确认。");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4">
        <div>
          <p className="text-[15px] text-ink-muted">当前身份</p>
          <p className="mt-1 font-medium text-ink">{displayName}</p>
        </div>
        <div className="flex items-center gap-3 text-[15px]">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center text-ink-muted hover:text-brand"
          >
            返回首页
          </Link>
          <button
            type="button"
            onClick={logout}
            disabled={loggingOut || !isOnline}
            className={`min-h-11 rounded-full border border-line px-4 text-ink-muted ${COLOR_TRANSITION} ${FOCUS_RING} hover:border-brand/30 hover:text-brand disabled:opacity-60`}
          >
            {loggingOut ? "登出中…" : "登出"}
          </button>
        </div>
      </div>

      {!isOnline ? (
        <p
          role="status"
          className="rounded-xl border border-line bg-surface px-4 py-3 text-[15px] text-ink-muted"
        >
          网络已断开。恢复后可继续创建或加入房间；写操作不会自动重试。
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          aria-atomic="true"
          className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          {error}
        </p>
      ) : null}

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-brand/10 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-brand">快速开局</p>
          <p className="mt-1 text-sm text-ink-muted">
            一键创建 6 人房间，进入后把邀请码发给朋友。
          </p>
          <p className="mt-1 text-[13px] text-ink-muted">
            没有朋友在线？可以先和机器人练习一局《落槌》。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={quickStart}
            disabled={pending !== null || !isOnline}
            className={`min-h-11 shrink-0 rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] font-medium text-brand ${COLOR_TRANSITION} ${FOCUS_RING} hover:bg-brand/15 disabled:opacity-60`}
          >
            {pending === "quick" ? "创建中…" : "快速开局"}
          </button>
          <button
            type="button"
            onClick={() => void practice()}
            disabled={pending !== null || !isOnline}
            className={`min-h-11 shrink-0 rounded-full border border-islands/40 bg-islands/10 px-5 text-[15px] font-medium text-islands ${COLOR_TRANSITION} ${FOCUS_RING} hover:bg-islands/15 disabled:opacity-60`}
          >
            {pending === "practice" ? "创建中…" : "练习《落槌》"}
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-surface p-6">
          <p className="text-xs tracking-[0.24em] text-brand">CREATE</p>
          <h2 className="mt-3 text-2xl font-medium text-ink">创建房间</h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            房间创建后生成邀请码，把码发给朋友即可加入。
          </p>
          <form onSubmit={create} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-[15px] text-ink-muted">房间名称</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                minLength={2}
                maxLength={30}
                required
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand"
                placeholder="例如：今晚的密令局"
              />
            </label>
            <label className="block">
              <span className="text-[15px] text-ink-muted">人数上限</span>
              <input
                value={maxPlayers}
                onChange={(event) => setMaxPlayers(Number(event.target.value))}
                type="number"
                min={2}
                max={20}
                required
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand"
              />
            </label>
            <button
              type="submit"
              disabled={pending !== null || !isOnline}
              className={`min-h-11 w-full rounded-xl bg-brand px-4 text-[15px] font-medium text-canvas transition-opacity ${FOCUS_RING} disabled:opacity-60`}
            >
              {pending === "create" ? "创建中…" : "创建房间"}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-line bg-surface p-6">
          <p className="text-xs tracking-[0.24em] text-islands">JOIN</p>
          <h2 className="mt-3 text-2xl font-medium text-ink">加入房间</h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            输入房主分享的邀请码。游客也可以加入。
          </p>
          <form onSubmit={join} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-[15px] text-ink-muted">房间邀请码</span>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                required
                maxLength={16}
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 font-mono uppercase tracking-[0.2em] text-ink focus:border-brand"
                placeholder="XXXX-XXXX"
              />
            </label>
            <button
              type="submit"
              disabled={pending !== null || !isOnline}
              className={`min-h-11 w-full rounded-xl border border-islands/40 bg-islands/10 px-4 text-[15px] font-medium text-islands ${COLOR_TRANSITION} ${FOCUS_RING} hover:bg-islands/15 disabled:opacity-60`}
            >
              {pending === "join" ? "加入中…" : "加入房间"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
