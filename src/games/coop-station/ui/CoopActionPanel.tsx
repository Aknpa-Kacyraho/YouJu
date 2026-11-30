"use client";

import { useState } from "react";
import {
  cellLabel,
  type Cell,
  type CoopStationView,
  type ModuleId,
  type ModuleView,
} from "../rules/types";

type ActionTab = "mark" | "place" | "rotate" | "swap" | "repair" | "pass";

const TABS: { id: ActionTab; label: string }[] = [
  { id: "mark", label: "标记" },
  { id: "place", label: "安装" },
  { id: "rotate", label: "旋转" },
  { id: "swap", label: "交换" },
  { id: "repair", label: "维修" },
  { id: "pass", label: "跳过" },
];

function orientationArrow(orientation: number): string {
  return ["↑", "→", "↓", "←"][orientation] ?? "?";
}

function orientationLabel(orientation: number): string {
  return ["上", "右", "下", "左"][orientation] ?? "未知";
}

function cellKey(cell: Cell): string {
  return `${cell.row}:${cell.col}`;
}

export function CoopActionPanel({
  view,
  canAct,
  acting,
  onAction,
}: {
  view: CoopStationView;
  canAct: boolean;
  acting: string | null;
  onAction: (type: string, payload: Record<string, unknown>) => void;
}) {
  const [tab, setTab] = useState<ActionTab>("mark");
  const [placeZone, setPlaceZone] = useState<number | "">("");
  const [placeModule, setPlaceModule] = useState<ModuleId | "">("");
  const [swapA, setSwapA] = useState<ModuleId | "">("");
  const [swapB, setSwapB] = useState<ModuleId | "">("");

  const obstacles = new Set(view.board.obstacles.map(cellKey));
  const leaks = new Set(view.board.leaks.map(cellKey));
  const disabled = !canAct || acting !== null;

  const selfAuthorities =
    view.authorities.find((authority) => authority.seat === view.selfSeat)
      ?.modules ?? [];

  const availablePlaceZones = view.board.zones.filter(
    (zone) => zone.mark !== null && zone.module === null,
  );
  const effectivePlaceZone =
    typeof placeZone === "number" &&
    availablePlaceZones.some((zone) => zone.id === placeZone)
      ? placeZone
      : (availablePlaceZones[0]?.id ?? "");
  const placeZoneObject =
    typeof effectivePlaceZone === "number"
      ? view.board.zones.find((zone) => zone.id === effectivePlaceZone)
      : undefined;

  const moduleOptions = view.modules.filter(
    (module) => module.zone !== effectivePlaceZone,
  );
  const effectivePlaceModule =
    placeModule !== "" &&
    moduleOptions.some((module) => module.id === placeModule) &&
    (moduleOptions.find((module) => module.id === placeModule)?.zone !== null ||
      selfAuthorities.includes(placeModule))
      ? placeModule
      : "";

  const swapAObject = view.modules.find((module) => module.id === swapA);
  const swapBObject = view.modules.find((module) => module.id === swapB);
  const bothCargo =
    swapAObject?.zone === null && swapBObject?.zone === null;

  function location(module: ModuleView): string {
    if (module.zone === null || module.cell === null) return "货舱";
    const zone = view.board.zones.find((item) => item.id === module.zone);
    const cell = zone?.cells[module.cell];
    return zone && cell ? `${zone.name} 区 ${cellLabel(cell)}` : "未知位置";
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-2xl font-medium text-ink">你的行动</h2>
        <span className="text-xs text-ink-muted">
          {canAct ? "本回合 1 个棋盘行动" : "等待你的回合"}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1 sm:grid-cols-6">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`min-h-11 rounded-full border px-2 text-[13px] ${
              tab === item.id
                ? "border-brand/50 bg-brand/15 text-brand"
                : "border-line text-ink-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!canAct ? (
        <p className="mt-3 rounded-xl border border-line bg-surface-raised px-3 py-2 text-[13px] leading-5 text-ink-muted">
          只有轮到你时才能提交棋盘行动。你可以先查看公共棋盘和线索。
        </p>
      ) : null}

      <div className="mt-4">
        {tab === "mark" ? (
          <div className="space-y-4">
            {view.board.zones.map((zone) => {
              const installed = view.modules.find(
                (module) => module.zone === zone.id,
              );
              return (
                <div key={zone.id}>
                  <p className="text-[15px] text-ink">
                    {zone.name} 区 · 朝向要求{" "}
                    {orientationArrow(zone.requirement)} ·{" "}
                    {zone.mark === null
                      ? "未标记"
                      : `当前标记 ${
                          zone.cells[zone.mark]
                            ? cellLabel(zone.cells[zone.mark]!)
                            : "?"
                        }`}
                    {installed ? ` · 已安装 ${installed.id}` : ""}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {zone.cells.map((cell, cellIndex) => {
                      const blocked =
                        obstacles.has(cellKey(cell)) ||
                        leaks.has(cellKey(cell));
                      const moduleHere =
                        installed !== undefined && installed.cell === cellIndex;
                      const noChange =
                        installed === undefined
                          ? zone.mark === cellIndex
                          : moduleHere;
                      const isDisabled =
                        disabled || blocked || moduleHere || noChange;
                      return (
                        <button
                          key={cellIndex}
                          type="button"
                          disabled={isDisabled}
                          onClick={() =>
                            onAction("mark", {
                              zone: zone.id,
                              cell: cellIndex,
                            })
                          }
                          className="min-h-11 rounded-xl border border-line bg-surface-raised px-2 text-left text-[13px] leading-5 text-ink disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {cellLabel(cell)} · {["左上", "右上", "左下", "右下"][cellIndex]}
                          {blocked ? " · 阻挡" : ""}
                          {moduleHere ? " · 模块" : ""}
                          {noChange && !moduleHere ? " · 已标记" : ""}
                        </button>
                      );
                    })}
                  </div>
                  {installed ? (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      标记新格会把 {installed.id} 移到该格。
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {tab === "place" ? (
          <div className="space-y-3">
            {availablePlaceZones.length === 0 ? (
              <p className="text-[15px] leading-6 text-ink-muted">
                没有可安装的目标区：需要先给一个空区做标记。
              </p>
            ) : (
              <>
                <label className="block text-[13px] text-ink-muted">
                  目标区
                  <select
                    value={effectivePlaceZone}
                    onChange={(event) => {
                      setPlaceZone(Number(event.target.value));
                      setPlaceModule("");
                    }}
                    disabled={disabled}
                    className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink"
                  >
                    {availablePlaceZones.map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.name} 区 ·{" "}
                        {zone.cells[zone.mark!]
                          ? cellLabel(zone.cells[zone.mark!]!)
                          : "?"}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[13px] text-ink-muted">
                  模块
                  <select
                    value={effectivePlaceModule}
                    onChange={(event) =>
                      setPlaceModule(event.target.value as ModuleId | "")
                    }
                    disabled={disabled}
                    className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink"
                  >
                    <option value="">选择模块</option>
                    {moduleOptions.map((module) => {
                      const authorized =
                        module.zone !== null ||
                        selfAuthorities.includes(module.id);
                      return (
                        <option
                          key={module.id}
                          value={module.id}
                          disabled={!authorized}
                        >
                          {module.id} · {location(module)}
                          {authorized ? "" : " · 未授权"}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={
                    disabled ||
                    effectivePlaceZone === "" ||
                    effectivePlaceModule === ""
                  }
                  onClick={() =>
                    onAction("place", {
                      module: effectivePlaceModule,
                      zone: effectivePlaceZone,
                    })
                  }
                  className="min-h-11 w-full rounded-full border border-brand/50 bg-brand/15 px-4 text-[15px] text-brand disabled:cursor-not-allowed disabled:opacity-45"
                >
                  放入目标区
                </button>
                <p className="text-[12px] leading-5 text-ink-muted">
                  从货舱安装需要该模块授权；已安装模块迁移不需要授权。
                  {placeZoneObject ? ` 目标标记：${placeZoneObject.name} 区。` : ""}
                </p>
              </>
            )}
          </div>
        ) : null}

        {tab === "rotate" ? (
          <ul className="space-y-2">
            {view.modules.map((module) => (
              <li
                key={module.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-raised px-3 py-3"
              >
                <div>
                  <p className="text-[15px] text-ink">
                    {module.id} · {orientationArrow(module.orientation)}（
                    {orientationLabel(module.orientation)}）
                  </p>
                  <p className="text-[12px] text-ink-muted">
                    {location(module)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onAction("rotate", { module: module.id })}
                  className="min-h-11 rounded-full border border-line px-4 text-[13px] text-ink-muted disabled:cursor-not-allowed disabled:opacity-45"
                >
                  旋转 +1
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {tab === "swap" ? (
          <div className="space-y-3">
            <label className="block text-[13px] text-ink-muted">
              模块 A
              <select
                value={swapA}
                onChange={(event) =>
                  setSwapA(event.target.value as ModuleId | "")
                }
                disabled={disabled}
                className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink"
              >
                <option value="">选择模块</option>
                {view.modules.map((module) => (
                  <option key={module.id} value={module.id}>
                    {module.id} · {location(module)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[13px] text-ink-muted">
              模块 B
              <select
                value={swapB}
                onChange={(event) =>
                  setSwapB(event.target.value as ModuleId | "")
                }
                disabled={disabled}
                className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink"
              >
                <option value="">选择模块</option>
                {view.modules.map((module) => (
                  <option key={module.id} value={module.id}>
                    {module.id} · {location(module)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={
                disabled ||
                swapA === "" ||
                swapB === "" ||
                swapA === swapB ||
                bothCargo
              }
              onClick={() => onAction("swap", { a: swapA, b: swapB })}
              className="min-h-11 w-full rounded-full border border-brand/50 bg-brand/15 px-4 text-[15px] text-brand disabled:cursor-not-allowed disabled:opacity-45"
            >
              交换位置
            </button>
            <p className="text-[12px] leading-5 text-ink-muted">
              两个货舱模块不能交换；货舱模块进入目标区仍需要授权。
            </p>
          </div>
        ) : null}

        {tab === "repair" ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={disabled || view.pressure <= 0}
              onClick={() => onAction("repair", { target: "pressure" })}
              className="min-h-11 w-full rounded-full border border-line px-4 text-left text-[15px] text-ink disabled:cursor-not-allowed disabled:opacity-45"
            >
              维修压力 · 当前 {view.pressure}/{view.maxPressure}
            </button>
            {view.board.leaks.length === 0 ? (
              <p className="text-[13px] text-ink-muted">没有临时泄漏。</p>
            ) : (
              view.board.leaks.map((leak) => (
                <button
                  key={cellKey(leak)}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onAction("repair", {
                      target: "leak",
                      cell: { row: leak.row, col: leak.col },
                    })
                  }
                  className="min-h-11 w-full rounded-full border border-line px-4 text-left text-[15px] text-ink disabled:cursor-not-allowed disabled:opacity-45"
                >
                  维修临时泄漏 · {cellLabel(leak)}
                </button>
              ))
            )}
            <p className="text-[12px] leading-5 text-ink-muted">
              维修 1 次只处理压力或 1 个泄漏，并消耗本回合行动。
            </p>
          </div>
        ) : null}

        {tab === "pass" ? (
          <div className="space-y-3">
            <p className="text-[15px] leading-6 text-ink-muted">
              跳过本回合的棋盘行动。若还有线索没公开，可以先公开再跳过。
            </p>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAction("pass", {})}
              className="min-h-11 w-full rounded-full border border-line px-4 text-[15px] text-ink-muted disabled:cursor-not-allowed disabled:opacity-45"
            >
              跳过本回合
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
