"use client";

import {
  cellLabel,
  type Cell,
  type CoopStationView,
  type ModuleId,
  type ZoneView,
} from "../rules/types";

const ORIENTATION_ARROWS = ["↑", "→", "↓", "←"];

function orientationArrow(orientation: number): string {
  return ORIENTATION_ARROWS[orientation] ?? "?";
}

function orientationLabel(orientation: number): string {
  return ["上", "右", "下", "左"][orientation] ?? "未知";
}

function keyOf(cell: Cell): string {
  return `${cell.row}:${cell.col}`;
}

export function CoopBoard({ view }: { view: CoopStationView }) {
  const zoneByCell = new Map<
    string,
    { zone: ZoneView; cellIndex: number }
  >();
  for (const zone of view.board.zones) {
    zone.cells.forEach((cell, cellIndex) => {
      zoneByCell.set(keyOf(cell), { zone, cellIndex });
    });
  }

  const obstacleByCell = new Map(
    view.board.obstacles.map((obstacle) => [keyOf(obstacle), obstacle]),
  );
  const leakCells = new Set(view.board.leaks.map(keyOf));

  const moduleByCell = new Map<
    string,
    { module: ModuleId; orientation: number; zone: ZoneView }
  >();
  for (const moduleState of view.modules) {
    if (moduleState.zone === null || moduleState.cell === null) continue;
    const zone = view.board.zones.find((item) => item.id === moduleState.zone);
    const cell = zone?.cells[moduleState.cell];
    if (!zone || !cell) continue;
    moduleByCell.set(keyOf(cell), {
      module: moduleState.id,
      orientation: moduleState.orientation,
      zone,
    });
  }

  const cells: Cell[] = [];
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 6; col += 1) cells.push({ row, col });
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-2xl font-medium text-ink">空间站棋盘</h2>
          <p className="mt-1 text-[13px] text-ink-muted">
            6×6 · 3 个目标区 · 标记与模块公开
          </p>
        </div>
        <p className="text-xs text-ink-muted">箭头 = 模块朝向</p>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {view.board.zones.map((zone) => {
          const installedModule = view.modules.find(
            (item) => item.zone === zone.id,
          );
          return (
            <div
              key={zone.id}
              className="rounded-xl border border-brand/25 bg-brand/5 px-2 py-2"
            >
              <p className="text-sm font-medium text-brand">
                {zone.name} 区 · 朝向 {orientationArrow(zone.requirement)}
              </p>
              <p className="mt-0.5 text-[11px] leading-4 text-ink-muted">
                {zone.mark === null
                  ? "未标记"
                  : `标记 ${cellLabel(zone.cells[zone.mark]!)}`}
                {" · "}
                {installedModule
                  ? `${installedModule.id} ${orientationArrow(installedModule.orientation)}`
                  : "空"}
              </p>
            </div>
          );
        })}
      </div>

      <div
        role="grid"
        aria-label="6×6 空间站棋盘"
        className="mt-3 grid grid-cols-6 gap-1"
      >
        {cells.map((cell) => {
          const zoneInfo = zoneByCell.get(keyOf(cell));
          const moduleAtCell = moduleByCell.get(keyOf(cell));
          const obstacle = obstacleByCell.get(keyOf(cell));
          const leak = leakCells.has(keyOf(cell));
          const marked =
            zoneInfo !== undefined && zoneInfo.zone.mark === zoneInfo.cellIndex;
          const topLeft = zoneInfo?.cellIndex === 0;

          const labelParts = [cellLabel(cell)];
          if (zoneInfo) {
            labelParts.push(`${zoneInfo.zone.name} 区`);
            labelParts.push(`要求朝向 ${orientationLabel(zoneInfo.zone.requirement)}`);
          }
          if (marked) labelParts.push("接口标记");
          if (moduleAtCell) {
            labelParts.push(
              `模块 ${moduleAtCell.module}，朝向 ${orientationLabel(moduleAtCell.orientation)}`,
            );
          }
          if (obstacle) {
            labelParts.push(
              obstacle.kind === "rubble" ? "永久废墟" : "永久冷却泄漏",
            );
          }
          if (leak) labelParts.push("临时泄漏");

          return (
            <div
              key={keyOf(cell)}
              role="gridcell"
              aria-label={labelParts.join("，")}
              className={`relative flex aspect-square min-h-11 min-w-0 flex-col items-center justify-center overflow-hidden rounded-lg border text-center ${
                zoneInfo
                  ? "border-brand/30 bg-brand/10"
                  : "border-line bg-surface-raised"
              } ${marked ? "ring-1 ring-success/70" : ""}`}
            >
              <span className="absolute left-1 top-0.5 text-[10px] leading-3 text-ink-muted">
                {cellLabel(cell)}
              </span>
              {topLeft ? (
                <span className="absolute right-1 top-0.5 text-[10px] leading-3 text-brand">
                  {zoneInfo?.zone.name}
                </span>
              ) : null}
              {moduleAtCell ? (
                <span className="mt-1 block text-[14px] font-semibold leading-4 text-brand">
                  {moduleAtCell.module}
                  <span className="block text-[12px] font-normal text-ink">
                    {orientationArrow(moduleAtCell.orientation)}
                  </span>
                </span>
              ) : obstacle ? (
                <span className="mt-1 text-[13px] leading-4 text-ink-muted">
                  障
                </span>
              ) : leak ? (
                <span className="mt-1 text-[13px] leading-4 text-danger">
                  漏
                </span>
              ) : marked ? (
                <span className="mt-1 text-[13px] leading-4 text-success">
                  标
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-xs leading-5 text-ink-muted">
        区名 α/β/γ 表示 2×2 目标区；深色边框格是目标区。
        障 = 永久障碍 · 漏 = 临时泄漏 · 标 = 接口标记。障碍与泄漏会阻挡标记和放置；
        模块必须放在标记格上。
      </p>
    </section>
  );
}
