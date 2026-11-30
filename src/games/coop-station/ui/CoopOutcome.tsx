"use client";

import Link from "next/link";
import { FOCUS_RING } from "@/components/focus-ring";
import {
  MODULE_LABELS,
  ZONE_CELL_LABELS,
  type CoopStationView,
} from "../rules/types";

function resultMark(value: boolean): string {
  return value ? "✓" : "✗";
}

export function CoopOutcome({
  view,
  gameId,
  roomCode,
  playerName,
}: {
  view: CoopStationView;
  gameId: string;
  roomCode: string | null;
  playerName: (seat: number) => string;
}) {
  const outcome = view.outcome;
  if (!outcome) return null;

  return (
    <section
      role="status"
      aria-atomic="true"
      className={`rounded-2xl border px-5 py-5 ${
        outcome.won
          ? "border-success/40 bg-success/10"
          : "border-danger/40 bg-danger/5"
      }`}
    >
      <p className="text-xs tracking-[0.2em] text-ink-muted">对局结束</p>
      <h2 className="mt-1 font-display text-3xl font-semibold text-ink">
        {outcome.won ? "空间站修复成功 · 全队获胜" : "任务失败"}
      </h2>
      <p className="mt-2 text-[15px] leading-6 text-ink-muted">
        完成度 {outcome.completion}/3
        {outcome.failureReason ? ` · ${outcome.failureReason}` : ""}
      </p>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-[15px] font-medium text-ink">目标区复盘</h3>
          <ul className="mt-2 space-y-2">
            {outcome.zoneResults.map((result) => {
              const zone = view.board.zones.find(
                (item) => item.id === result.zone,
              );
              return (
                <li
                  key={result.zone}
                  className="rounded-xl border border-line bg-surface px-3 py-2 text-[13px] leading-5 text-ink-muted"
                >
                  <span className="text-ink">
                    {result.name} 区 · {result.correct ? "正确" : "未完成"}
                  </span>
                  <span className="mt-1 block">
                    模块 {resultMark(result.module)} · 格子{" "}
                    {resultMark(result.cell)} · 朝向{" "}
                    {resultMark(result.orientation)}
                    {zone ? ` · 要求 ${zone.requirement}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <h3 className="text-[15px] font-medium text-ink">真实解</h3>
          <ul className="mt-2 space-y-2">
            {view.board.zones.map((zone) => {
              const moduleId = outcome.solution.zoneModule[zone.id];
              const cell = outcome.solution.zoneCell[zone.id];
              if (moduleId === undefined || cell === undefined) return null;
              return (
                <li
                  key={zone.id}
                  className="rounded-xl border border-brand/25 bg-brand/5 px-3 py-2 text-[13px] leading-5 text-ink-muted"
                >
                  <span className="text-ink">
                    {zone.name} 区：{MODULE_LABELS[moduleId]}
                  </span>
                  <span className="mt-1 block">
                    {ZONE_CELL_LABELS[cell] ?? "?"} · 朝向要求{" "}
                    {zone.requirement}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="text-[15px] font-medium text-ink">全部线索</h3>
          <ul className="mt-2 space-y-2">
            {outcome.allClues.map((clue) => (
              <li
                key={clue.id}
                className="rounded-xl bg-surface px-3 py-2 text-[13px] leading-5 text-ink-muted"
              >
                <span className="text-ink">{clue.text}</span>
                <span className="mt-0.5 block text-[11px]">
                  {playerName(clue.ownerSeat)}
                  {clue.shared ? " · 已公开" : " · 未公开"}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-[15px] font-medium text-ink">行动统计</h3>
          <ul className="mt-2 space-y-2">
            {outcome.stats.map((entry) => (
              <li
                key={entry.seat}
                className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2 text-[13px] text-ink-muted"
              >
                <span>{playerName(entry.seat)}</span>
                <span>
                  {entry.actions} 行动 · {entry.reveals} 公开
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Link
          href={roomCode ? `/rooms/${roomCode}` : "/rooms"}
          className={`min-h-11 rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] leading-[44px] text-brand ${FOCUS_RING}`}
        >
          {roomCode ? "返回房间，再来一局" : "返回大厅"}
        </Link>
        <Link
          href={`/feedback?gameType=coop-station&gameId=${encodeURIComponent(
            gameId,
          )}${
            roomCode ? `&roomCode=${encodeURIComponent(roomCode)}` : ""
          }&pagePath=${encodeURIComponent(`/games/${gameId}`)}`}
          className={`min-h-11 rounded-full border border-line px-5 text-[15px] leading-[44px] text-ink-muted ${FOCUS_RING}`}
        >
          反馈这局
        </Link>
        <Link
          href="/rooms"
          className={`min-h-11 rounded-full border border-line px-5 text-[15px] leading-[44px] text-ink-muted ${FOCUS_RING}`}
        >
          房间入口
        </Link>
      </div>
    </section>
  );
}
