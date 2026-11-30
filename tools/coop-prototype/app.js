/**
 * 《共谋》2 人本地原型 UI。
 * 所有规则判定调用 rules.mjs；UI 不做乐观状态变更。
 */

import {
  applyAction,
  cellName,
  createGame,
  currentPrivateSeat,
  ORIENTATION_ARROWS,
  PRESSURE_MAX,
  viewFor,
} from "./rules.mjs";

const ZONE_POSITIONS = ["左上", "右上", "左下", "右下"];
const ACTION_LABELS = {
  mark: "标记",
  place: "放置",
  rotate: "旋转",
  swap: "交换",
  repair: "维修",
  pass: "跳过",
};
const DEFAULT_SEED = "playtest-01";

const state = {
  game: null,
  seed: DEFAULT_SEED,
  handoffAckSeat: null,
  selectedAction: null,
  error: "",
  notice: "",
};

function esc(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return character;
    }
  });
}

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function readSeedFromUrl() {
  const requested = new URLSearchParams(window.location.search).get("seed");
  return requested?.trim() || DEFAULT_SEED;
}

function writeSeedToUrl(seed) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("seed", seed);
    window.history.replaceState(null, "", url);
  } catch {
    // file:// 或受限历史环境下仍可游戏，只是不更新地址栏。
  }
}

function makeSeed() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) {
    return cryptoApi.randomUUID().slice(0, 8);
  }
  if (cryptoApi?.getRandomValues) {
    const values = new Uint32Array(1);
    cryptoApi.getRandomValues(values);
    return `seed-${values[0].toString(36)}`;
  }
  // 仅用于 UI 生成 seed，不参与游戏规则。
  return `seed-${Date.now().toString(36)}`;
}

function start(seed) {
  state.game = createGame(seed);
  state.seed = state.game.seed;
  state.handoffAckSeat = null;
  state.selectedAction = null;
  state.error = "";
  state.notice = "";
  writeSeedToUrl(state.seed);
  render();
  window.scrollTo(0, 0);
}

function currentSeat() {
  return state.game ? currentPrivateSeat(state.game) : null;
}

/* ------------------------------------------------------------------ */
/* 顶部与全局状态                                                      */
/* ------------------------------------------------------------------ */

function renderTopbar() {
  const meta = document.getElementById("topbar-meta");
  const footerSeed = document.getElementById("footer-seed");
  if (!meta) return;
  if (!state.game) {
    meta.innerHTML = "";
    if (footerSeed) footerSeed.textContent = "";
    return;
  }
  const game = state.game;
  const phase =
    game.phase === "finished"
      ? "已结算"
      : game.phase === "comm"
        ? "通讯阶段"
        : "行动阶段";
  meta.innerHTML = `
    <span class="meta-pill">第 ${game.round}/${game.roundsTotal} 回合</span>
    <span class="meta-pill">${phase}</span>
    <span class="meta-pill ${game.pressure >= PRESSURE_MAX ? "is-danger" : ""}">压力 ${game.pressure}/${PRESSURE_MAX}</span>
    <span class="meta-pill meta-pill--seed" title="本局 seed">seed ${esc(game.seed)}</span>
  `;
  if (footerSeed) footerSeed.textContent = `seed ${game.seed}`;
}

function renderBanners() {
  const error = document.getElementById("error-banner");
  if (error) {
    error.hidden = !state.error;
    error.textContent = state.error ? `行动未执行：${state.error}` : "";
  }
  const notice = document.getElementById("notice-banner");
  if (notice) {
    notice.hidden = !state.notice;
    notice.textContent = state.notice;
  }
}

function render() {
  renderTopbar();
  renderBanners();
  const app = document.getElementById("app");
  if (!app) return;
  if (!state.game) {
    app.innerHTML = `
      <section class="panel loading">
        <h2>正在生成空间站…</h2>
        <p>本地规则与 seed 正在初始化。</p>
      </section>
    `;
    return;
  }
  if (state.game.phase === "finished") {
    app.innerHTML = renderSettlement();
    return;
  }
  const seat = currentSeat();
  if (seat === null) {
    app.innerHTML = `
      <section class="panel fatal" role="alert">
        <h2>对局状态异常</h2>
        <p>找不到当前玩家。请重开一局。</p>
        <div class="form-actions">
          <button type="button" class="primary" data-action="restart-same-seed">同 seed 重开</button>
          <button type="button" data-action="new-seed">换新 seed</button>
        </div>
      </section>
    `;
    return;
  }
  const view = viewFor(state.game, seat);
  app.innerHTML = `
    <div class="game-layout">
      ${renderTurnPanel(view, seat)}
      ${renderBoardPanel(view)}
      ${renderPublicClues(view)}
      ${renderLog(view)}
    </div>
  `;
}

/* ------------------------------------------------------------------ */
/* 当前玩家面板                                                        */
/* ------------------------------------------------------------------ */

function renderTurnPanel(view, seat) {
  const isComm = view.phase === "comm";
  const phaseText = isComm ? "通讯阶段" : "行动阶段";
  const needsHandoff = state.handoffAckSeat !== seat;
  return `
    <section class="panel turn-panel" id="turn-panel" aria-labelledby="turn-title">
      <div class="panel-head">
        <div>
          <p class="eyebrow">第 ${view.round} / ${view.roundsTotal} 回合 · 每人 1 个棋盘行动</p>
          <h2 id="turn-title">${phaseText} · 玩家 ${seat + 1}</h2>
        </div>
        <span class="pill ${isComm ? "pill--comm" : "pill--action"}">${phaseText}</span>
      </div>
      ${renderStatusRow(view)}
      ${
        needsHandoff
          ? renderHandoff(seat)
          : isComm
            ? renderComm(view, seat)
            : renderActionPhase(view, seat)
      }
    </section>
  `;
}

function renderStatusRow(view) {
  const marked = view.board.zones.filter((zone) => zone.mark !== null).length;
  const pips = Array.from(
    { length: PRESSURE_MAX },
    (_, index) =>
      `<span class="pressure-pip${index < view.pressure ? " is-filled" : ""}" aria-hidden="true"></span>`,
  ).join("");
  return `
    <div class="status-row">
      <div class="status-block">
        <span class="status-label">压力</span>
        <span class="pressure" aria-label="压力 ${view.pressure} / ${PRESSURE_MAX}">
          ${pips}<span class="pressure-text">${view.pressure}/${PRESSURE_MAX}</span>
        </span>
      </div>
      <div class="status-block">
        <span class="status-label">已标记</span>
        <strong>${marked}/3</strong>
      </div>
      <div class="status-block">
        <span class="status-label">已安装</span>
        <strong>${view.installedCount}/3</strong>
      </div>
      <div class="status-block">
        <span class="status-label">朝向匹配</span>
        <strong>${view.orientationMatches}/3</strong>
      </div>
    </div>
    <p class="meta-line">“朝向匹配”只比较已安装模块与公开的区要求；模块/格是否正确要到结算才公开。</p>
  `;
}

function renderHandoff(seat) {
  return `
    <div class="handoff" role="group" aria-labelledby="handoff-title">
      <p class="eyebrow">私密信息 · 请先确认</p>
      <h3 id="handoff-title">请把设备交给玩家 ${seat + 1}</h3>
      <p>确认其他玩家看不到屏幕后，再查看私有线索并行动。公共棋盘与已公开线索仍可见。</p>
      <button type="button" class="primary" data-action="ack-handoff">
        我是玩家 ${seat + 1}，继续
      </button>
    </div>
  `;
}

function renderComm(view, seat) {
  const unpublished = view.privateClues.filter((clue) => !clue.shared);
  const sharedCount = view.privateClues.length - unpublished.length;
  const list =
    unpublished.length === 0
      ? `<p class="empty">没有未公开线索。</p>`
      : `<ul class="clue-list clue-list--private">
          ${unpublished
            .map(
              (clue) => `
            <li class="private-clue">
              <p>${esc(clue.text)}</p>
              <button type="button" class="primary" data-action="reveal" data-clue-id="${esc(clue.id)}">
                公开这条
              </button>
            </li>
          `,
            )
            .join("")}
        </ul>`;
  return `
    <div class="turn-body">
      <p class="hint">通讯阶段免费：每回合可公开 1 条自己的线索，不消耗棋盘行动。</p>
      <h3 id="private-title" tabindex="-1">你的私有线索 <span class="muted">仅玩家 ${seat + 1} 可见</span></h3>
      ${list}
      <div class="form-actions">
        <button type="button" data-action="skip-comm">本回合不公开</button>
      </div>
      <p class="meta-line">已公开 ${sharedCount} 条 · 还有 ${unpublished.length} 条未公开</p>
    </div>
  `;
}

function renderActionPhase(view, seat) {
  const authority =
    view.authorities.find((entry) => entry.seat === seat)?.modules ?? [];
  return `
    <div class="turn-body">
      <p class="hint">服务端规则会校验每个行动；失败不会改变局面，也不会消耗行动。</p>
      ${renderMyClues(view)}
      <div class="authority-box">
        <strong>你的货舱安装授权</strong>
        <p>${authority.length > 0 ? authority.join("、") : "无"}</p>
        <p class="meta-line">授权只限制“从货舱装入目标区”；旋转、迁移已安装模块、交换不受限制。</p>
      </div>
      ${renderActionPicker(view, seat)}
    </div>
  `;
}

function renderMyClues(view) {
  if (view.privateClues.length === 0) return "";
  const unpublished = view.privateClues.filter((clue) => !clue.shared).length;
  return `
    <details class="my-clues" ${unpublished > 0 ? "open" : ""}>
      <summary>我的线索 <span class="muted">（${unpublished} 条未公开）</span></summary>
      <ul class="clue-list clue-list--compact">
        ${view.privateClues
          .map(
            (clue) => `
          <li>
            <span class="clue-state ${clue.shared ? "is-shared" : ""}">${clue.shared ? "已公开" : "未公开"}</span>
            <span>${esc(clue.text)}</span>
          </li>
        `,
          )
          .join("")}
      </ul>
    </details>
  `;
}

function renderActionPicker(view, seat) {
  const choices = [
    ["mark", "标记", "设置或移动区内接口标记"],
    ["place", "放置", "把模块放到有标记的空区"],
    ["rotate", "旋转", "模块朝向 +1"],
    ["swap", "交换", "交换两个模块的位置"],
    ["repair", "维修", "降低压力或移除泄漏"],
    ["pass", "跳过", "本回合不执行棋盘行动"],
  ];
  const buttons = choices
    .map(([kind, title, description]) => {
      const selected = state.selectedAction === kind;
      return `
        <button
          type="button"
          class="action-choice${selected ? " is-selected" : ""}"
          data-action="select-action"
          data-kind="${kind}"
          aria-pressed="${selected}"
        >
          <span class="action-choice-title">${title}</span>
          <span class="action-choice-desc">${description}</span>
        </button>
      `;
    })
    .join("");
  return `
    <div class="action-picker">
      <h3>选择行动</h3>
      <div class="action-grid">${buttons}</div>
      ${state.selectedAction ? renderActionForm(view, seat, state.selectedAction) : `<p class="meta-line">先选择一个行动，再填写目标。</p>`}
    </div>
  `;
}

function optionList(options, selectedValue) {
  return options
    .map((option) => {
      const selected = !option.disabled && option.value === selectedValue;
      return `<option value="${esc(option.value)}" ${option.disabled ? "disabled" : ""}${selected ? " selected" : ""}>${esc(option.label)}</option>`;
    })
    .join("");
}

function firstEnabled(options) {
  return options.find((option) => !option.disabled)?.value ?? "";
}

function disabledCount(options) {
  return options.filter((option) => !option.disabled).length;
}

function blockLabel(blocked) {
  return blocked ? " · 不可用" : "";
}

function renderActionForm(view, seat, kind) {
  if (kind === "mark") return renderMarkForm(view);
  if (kind === "place") return renderPlaceForm(view, seat);
  if (kind === "rotate") return renderRotateForm(view);
  if (kind === "swap") return renderSwapForm(view);
  if (kind === "repair") return renderRepairForm(view);
  if (kind === "pass") return renderPassForm();
  return "";
}

function formActions(label, disabled) {
  return `
    <div class="form-actions">
      <button type="submit" class="primary" ${disabled ? "disabled" : ""}>${label}</button>
      <button type="button" data-action="cancel-action">返回</button>
    </div>
  `;
}

function renderMarkForm(view) {
  const options = [];
  view.board.zones.forEach((zone) => {
    zone.cells.forEach((cell, index) => {
      const blocked =
        view.board.obstacles.some(
          (obstacle) => obstacle.row === cell.row && obstacle.col === cell.col,
        ) ||
        view.board.leaks.some(
          (leak) => leak.row === cell.row && leak.col === cell.col,
        );
      const current = zone.mark === index;
      options.push({
        value: `${zone.id}:${index}`,
        label: `${zone.name} 区 · ${cellName(cell.row, cell.col)}（${ZONE_POSITIONS[index]}）${current ? " · 当前标记" : ""}${blockLabel(blocked)}`,
        disabled: blocked || current,
      });
    });
  });
  const enabled = disabledCount(options);
  return `
    <form class="action-form" id="action-form" data-form="mark">
      <label class="field">
        <span>目标格</span>
        <select name="cell" required>${optionList(options, firstEnabled(options))}</select>
      </label>
      <p class="hint">标记为空区设置接口位置；若该区已有模块，会移动模块。障碍/泄漏格不可用。</p>
      ${formActions("执行标记", enabled === 0)}
    </form>
  `;
}

function renderPlaceForm(view, seat) {
  const modules = view.modules.map((moduleInfo) => {
    const installedZone = view.board.zones.find(
      (zone) => zone.module === moduleInfo.id,
    );
    const inCargo = view.cargo.includes(moduleInfo.id);
    const authorized =
      view.authorities
        .find((entry) => entry.seat === seat)
        ?.modules.includes(moduleInfo.id) ?? false;
    const disabled = inCargo && !authorized;
    return {
      value: moduleInfo.id,
      label: `${moduleInfo.id} · ${inCargo ? "货舱" : `${installedZone?.name ?? "?"} 区`} · 朝向 ${ORIENTATION_ARROWS[moduleInfo.orientation]}${disabled ? " · 未授权" : ""}`,
      disabled,
    };
  });
  const targets = view.board.zones
    .filter((zone) => zone.mark !== null && !zone.module)
    .map((zone) => {
      const cell = zone.cells[zone.mark];
      return {
        value: String(zone.id),
        label: `${zone.name} 区 · 标记 ${cellName(cell.row, cell.col)}`,
        disabled: false,
      };
    });
  const enabled = disabledCount(modules) > 0 && targets.length > 0;
  return `
    <form class="action-form" id="action-form" data-form="place">
      <label class="field">
        <span>模块</span>
        <select name="module" required>${optionList(modules, firstEnabled(modules))}</select>
      </label>
      <label class="field">
        <span>目标区</span>
        <select name="zone" required>${targets.length ? optionList(targets, firstEnabled(targets)) : `<option value="">没有可放置的空目标区</option>`}</select>
      </label>
      <p class="hint">目标区必须已有标记且没有模块。从货舱安装需要授权；迁移已安装模块不需要。</p>
      ${formActions("执行放置", !enabled)}
    </form>
  `;
}

function renderRotateForm(view) {
  const options = view.modules.map((moduleInfo) => {
    const zone = view.board.zones.find((item) => item.module === moduleInfo.id);
    return {
      value: moduleInfo.id,
      label: `${moduleInfo.id} · ${zone ? `${zone.name} 区` : "货舱"} · 当前 ${ORIENTATION_ARROWS[moduleInfo.orientation]}`,
      disabled: false,
    };
  });
  return `
    <form class="action-form" id="action-form" data-form="rotate">
      <label class="field">
        <span>模块</span>
        <select name="module" required>${optionList(options, firstEnabled(options))}</select>
      </label>
      <p class="hint">朝向按 ↑ → ↓ ← 循环 +1；货舱或已安装模块都可以旋转。</p>
      ${formActions("执行旋转", options.length === 0)}
    </form>
  `;
}

function renderSwapForm(view) {
  const options = view.modules.map((moduleInfo) => {
    const zone = view.board.zones.find((item) => item.module === moduleInfo.id);
    return {
      value: moduleInfo.id,
      label: `${moduleInfo.id} · ${zone ? `${zone.name} 区` : "货舱"} · ${ORIENTATION_ARROWS[moduleInfo.orientation]}`,
      disabled: false,
    };
  });
  const installed = view.modules.find(
    (moduleInfo) => !view.cargo.includes(moduleInfo.id),
  );
  const defaultA = installed ?? view.modules[0];
  const defaultB = view.modules.find((moduleInfo) => moduleInfo.id !== defaultA?.id);
  return `
    <form class="action-form" id="action-form" data-form="swap">
      <label class="field">
        <span>模块 A</span>
        <select name="a" required>${optionList(options, defaultA?.id ?? "")}</select>
      </label>
      <label class="field">
        <span>模块 B</span>
        <select name="b" required>${optionList(options, defaultB?.id ?? "")}</select>
      </label>
      <p class="hint">至少一个模块已安装；两个都在货舱会被拒绝。交换不改变标记格。</p>
      ${formActions("执行交换", options.length < 2)}
    </form>
  `;
}

function renderRepairForm(view) {
  const options = [];
  if (view.pressure > 0) {
    options.push({
      value: "pressure",
      label: `降低压力（当前 ${view.pressure}/${PRESSURE_MAX}）`,
      disabled: false,
    });
  }
  view.board.leaks.forEach((leak) => {
    options.push({
      value: `leak:${leak.row}:${leak.col}`,
      label: `移除 ${cellName(leak.row, leak.col)} 的临时泄漏`,
      disabled: false,
    });
  });
  return `
    <form class="action-form" id="action-form" data-form="repair">
      ${
        options.length
          ? `<label class="field"><span>维修目标</span><select name="target" required>${optionList(options, firstEnabled(options))}</select></label>`
          : `<p class="empty">当前没有可维修的压力或泄漏。</p>`
      }
      <p class="hint">一次只修一个目标；压力和泄漏要分开修。</p>
      ${formActions("执行维修", options.length === 0)}
    </form>
  `;
}

function renderPassForm() {
  return `
    <form class="action-form" id="action-form" data-form="pass">
      <p class="hint">跳过本回合的棋盘行动；不会获得额外行动。</p>
      ${formActions("确认跳过", false)}
    </form>
  `;
}

/* ------------------------------------------------------------------ */
/* 棋盘与公开信息                                                      */
/* ------------------------------------------------------------------ */

function renderBoardPanel(view) {
  return `
    <section class="panel board-panel" aria-labelledby="board-title">
      <div class="panel-head">
        <h2 id="board-title">空间站棋盘</h2>
        <span class="muted">6×6 · 3 个目标区</span>
      </div>
      ${renderBoard(view)}
      <div class="board-notes">
        ${renderZones(view)}
        ${renderModules(view)}
        ${renderAuthorities(view)}
      </div>
    </section>
  `;
}

function renderBoard(view) {
  const size = view.board.size;
  const zoneAt = new Map();
  view.board.zones.forEach((zone) => {
    zone.cells.forEach((cell, index) => {
      zoneAt.set(`${cell.row}:${cell.col}`, { zone, index });
    });
  });
  const obstacleAt = new Map(
    view.board.obstacles.map((obstacle) => [
      `${obstacle.row}:${obstacle.col}`,
      obstacle,
    ]),
  );
  const leakAt = new Map(
    view.board.leaks.map((leak) => [`${leak.row}:${leak.col}`, leak]),
  );
  const rows = [];
  for (let row = 0; row < size; row += 1) {
    const cells = [];
    for (let col = 0; col < size; col += 1) {
      const key = `${row}:${col}`;
      const zoneInfo = zoneAt.get(key);
      const obstacle = obstacleAt.get(key);
      const leak = leakAt.get(key);
      const moduleHere =
        zoneInfo &&
        zoneInfo.zone.mark === zoneInfo.index &&
        zoneInfo.zone.module
          ? view.modules.find((item) => item.id === zoneInfo.zone.module)
          : null;
      const markHere =
        zoneInfo &&
        zoneInfo.zone.mark === zoneInfo.index &&
        !moduleHere;
      const classes = ["cell"];
      if (zoneInfo) classes.push("cell--zone");
      if (obstacle) classes.push("cell--obstacle");
      if (leak) classes.push("cell--leak");
      if (moduleHere) classes.push("cell--module");
      if (markHere) classes.push("cell--mark");

      const labelParts = [cellName(row, col)];
      if (zoneInfo) {
        labelParts.push(`${zoneInfo.zone.name} 区`, ZONE_POSITIONS[zoneInfo.index]);
      }
      if (obstacle) {
        labelParts.push(
          obstacle.kind === "rubble" ? "永久障碍：废墟" : "永久障碍：冷却泄漏",
        );
      }
      if (leak) labelParts.push("临时泄漏");
      if (moduleHere) {
        labelParts.push(
          `模块 ${moduleHere.id}，朝向 ${ORIENTATION_ARROWS[moduleHere.orientation]}`,
        );
      } else if (markHere) {
        labelParts.push("已标记");
      }

      let content = `<span class="cell-coord">${cellName(row, col)}</span>`;
      if (zoneInfo && zoneInfo.index === 0) {
        content += `<span class="cell-zone">${zoneInfo.zone.name} ${ORIENTATION_ARROWS[zoneInfo.zone.requirement]}</span>`;
      }
      if (obstacle) {
        content += `<span class="cell-symbol" aria-hidden="true">▨</span>`;
      } else if (leak) {
        content += `<span class="cell-symbol cell-symbol--leak" aria-hidden="true">≈</span>`;
      } else if (moduleHere) {
        content += `<span class="cell-module">${moduleHere.id}</span><span class="cell-arrow" aria-hidden="true">${ORIENTATION_ARROWS[moduleHere.orientation]}</span>`;
      } else if (markHere) {
        content += `<span class="cell-mark" aria-hidden="true">●</span>`;
      }

      cells.push(
        `<div class="${classes.join(" ")}" role="gridcell" aria-colindex="${col + 1}" aria-label="${esc(labelParts.join("，"))}">${content}</div>`,
      );
    }
    rows.push(
      `<div class="board-row" role="row" aria-rowindex="${row + 1}">${cells.join("")}</div>`,
    );
  }
  return `
    <div class="board-wrap">
      <div class="board-grid" role="grid" aria-label="6 行 6 列空间站棋盘，3 个目标区" aria-rowcount="${size}" aria-colcount="${size}">
        ${rows.join("")}
      </div>
      <ul class="legend" aria-label="棋盘图例">
        <li><span class="legend-swatch legend-swatch--zone" aria-hidden="true"></span>目标区</li>
        <li><span class="legend-swatch legend-swatch--obstacle" aria-hidden="true"></span>▨ 永久障碍</li>
        <li><span class="legend-swatch legend-swatch--leak" aria-hidden="true"></span>≈ 临时泄漏</li>
        <li><span class="legend-mark" aria-hidden="true">●</span> 标记</li>
        <li><span class="legend-module">O2</span> 已安装模块 + 朝向</li>
      </ul>
    </div>
  `;
}

function renderZones(view) {
  return `
    <div class="zone-cards" aria-label="目标区状态">
      ${view.board.zones
        .map((zone) => {
          const installedModule = zone.module
            ? view.modules.find((item) => item.id === zone.module)
            : null;
          const markCell = zone.mark !== null ? zone.cells[zone.mark] : null;
          const orientationOk = installedModule
            ? installedModule.orientation === zone.requirement
            : null;
          return `
          <article class="zone-card">
            <div class="zone-card-head">
              <strong>${zone.name} 区</strong>
              <span class="pill">要求 ${ORIENTATION_ARROWS[zone.requirement]}</span>
            </div>
            <p><span class="muted">标记：</span>${markCell ? cellName(markCell.row, markCell.col) : "未标记"}</p>
            <p><span class="muted">模块：</span>${installedModule ? `${installedModule.id} ${ORIENTATION_ARROWS[installedModule.orientation]}` : "未安装"}</p>
            <p><span class="muted">朝向：</span>${installedModule ? (orientationOk ? "匹配" : "不匹配") : "—"}</p>
          </article>
        `;
        })
        .join("")}
    </div>
  `;
}

function renderModules(view) {
  return `
    <div class="module-table" aria-label="模块与安装授权">
      ${view.modules
        .map((moduleInfo) => {
          const zone = view.board.zones.find(
            (item) => item.module === moduleInfo.id,
          );
          const inCargo = view.cargo.includes(moduleInfo.id);
          const auth = view.authorities
            .filter((entry) => entry.modules.includes(moduleInfo.id))
            .map((entry) => `玩家 ${entry.seat + 1}`)
            .join("、");
          return `
          <div class="module-row">
            <span class="module-name">${moduleInfo.id}</span>
            <span class="module-arrow" aria-label="朝向">${ORIENTATION_ARROWS[moduleInfo.orientation]}</span>
            <span>${inCargo ? "货舱" : zone ? `${zone.name} 区` : "—"}</span>
            <span class="muted">授权：${auth || "无"}</span>
          </div>
        `;
        })
        .join("")}
    </div>
  `;
}

function renderAuthorities(view) {
  return `
    <div class="authority-table" aria-label="安装授权">
      ${view.authorities
        .map(
          (entry) => `
        <p><strong>玩家 ${entry.seat + 1}</strong>：${entry.modules.join("、")}</p>
      `,
        )
        .join("")}
      <p class="meta-line">授权公开；只限制从货舱安装，不限制旋转、迁移或交换。</p>
    </div>
  `;
}

function renderPublicClues(view) {
  const clues = view.publicClues;
  return `
    <section class="panel public-panel" aria-labelledby="public-clues-title">
      <div class="panel-head">
        <h2 id="public-clues-title">公共线索</h2>
        <span class="muted">${clues.length} 条</span>
      </div>
      ${
        clues.length === 0
          ? `<p class="empty">还没有公开线索。</p>`
          : `<ul class="clue-list">
              ${clues
                .map(
                  (clue) => `
                <li class="public-clue">
                  <span class="clue-owner">玩家 ${clue.ownerSeat + 1}</span>
                  <span>${esc(clue.text)}</span>
                </li>
              `,
                )
                .join("")}
            </ul>`
      }
      <p class="meta-line">公开线索对所有玩家可见；未公开线索只在本人确认后显示。</p>
    </section>
  `;
}

function renderLog(view) {
  const entries = view.actionLog.slice(-20).reverse();
  return `
    <section class="panel log-panel" aria-labelledby="log-title">
      <div class="panel-head">
        <h2 id="log-title">行动日志</h2>
        <span class="muted">最近 20 条 · 最新在上</span>
      </div>
      ${
        entries.length === 0
          ? `<p class="empty">暂无行动。</p>`
          : `<ol class="log" aria-label="行动日志，最新在上">
              ${entries
                .map(
                  (entry) => `
                <li>
                  <span class="log-meta">第 ${entry.round} 回合 · ${entry.seat === null ? "系统" : `玩家 ${entry.seat + 1}`}</span>
                  <span>${esc(entry.text)}</span>
                </li>
              `,
                )
                .join("")}
            </ol>`
      }
    </section>
  `;
}

/* ------------------------------------------------------------------ */
/* 结算                                                                */
/* ------------------------------------------------------------------ */

function renderSettlement() {
  const game = state.game;
  const outcome = game.outcome;
  const solution = outcome.solution;
  const stats = outcome.stats;
  const typeLabels = ACTION_LABELS;
  const typeSummary = Object.entries(stats.actionsByType)
    .map(([type, count]) => `${typeLabels[type] ?? type} ${count}`)
    .join(" · ");
  return `
    <div class="settlement">
      <section class="panel settlement-hero ${outcome.win ? "is-win" : "is-loss"}" aria-labelledby="settlement-title">
        <p class="eyebrow">任务结算 · seed ${esc(game.seed)}</p>
        <h2 id="settlement-title" tabindex="-1">${outcome.win ? "全队获胜" : "任务失败"}</h2>
        <p class="settlement-reason">${esc(outcome.reason)} · 完成度 ${outcome.completion} / 3</p>
        <div class="settlement-actions">
          <button type="button" class="primary" data-action="new-seed">换新 seed 再来一局</button>
          <button type="button" data-action="restart-same-seed">同 seed 重开</button>
          <button type="button" data-action="copy-seed">复制 seed</button>
        </div>
      </section>

      <section class="panel" aria-labelledby="results-title">
        <div class="panel-head">
          <h2 id="results-title">目标复盘</h2>
          <span class="muted">模块 / 格子 / 朝向</span>
        </div>
        <div class="result-grid">
          ${outcome.targetResults
            .map((result) => {
              const zone = game.board.zones[result.zone];
              const actualModule = result.module ?? "未安装";
              const actualCell =
                result.mark !== null
                  ? cellName(zone.cells[result.mark].row, zone.cells[result.mark].col)
                  : "未标记";
              const correctModule = solution.zoneModule[result.zone];
              const correctCell = zone.cells[solution.zoneCell[result.zone]];
              const orientation =
                result.module !== null
                  ? game.modules.find((item) => item.id === result.module)
                      ?.orientation
                  : null;
              return `
              <article class="result-card ${result.correct ? "is-correct" : "is-wrong"}">
                <div class="result-head">
                  <h3>${zone.name} 区</h3>
                  <span class="pill ${result.correct ? "pill--ok" : "pill--bad"}">${result.correct ? "正确" : "未完成"}</span>
                </div>
                <dl>
                  <div>
                    <dt>模块</dt>
                    <dd>${actualModule} <span class="${result.moduleCorrect ? "ok" : "bad"}">${result.moduleCorrect ? "✓" : "✗"}</span><span class="muted">（正确：${correctModule}）</span></dd>
                  </div>
                  <div>
                    <dt>格子</dt>
                    <dd>${actualCell} <span class="${result.cellCorrect ? "ok" : "bad"}">${result.cellCorrect ? "✓" : "✗"}</span><span class="muted">（正确：${cellName(correctCell.row, correctCell.col)}）</span></dd>
                  </div>
                  <div>
                    <dt>朝向</dt>
                    <dd>${orientation !== null ? ORIENTATION_ARROWS[orientation] : "—"} <span class="${result.orientationCorrect ? "ok" : "bad"}">${result.orientationCorrect ? "✓" : "✗"}</span><span class="muted">（要求：${ORIENTATION_ARROWS[zone.requirement]}）</span></dd>
                  </div>
                </dl>
              </article>
            `;
            })
            .join("")}
        </div>
        <p class="meta-line">真实解：${outcome.targetResults
          .map((result) => {
            const zone = game.board.zones[result.zone];
            const cell = zone.cells[solution.zoneCell[result.zone]];
            return `${zone.name} = ${solution.zoneModule[result.zone]} @ ${cellName(cell.row, cell.col)}`;
          })
          .join(" · ")}</p>
      </section>

      <section class="panel" aria-labelledby="stats-title">
        <div class="panel-head">
          <h2 id="stats-title">统计</h2>
          <span class="muted">公开线索不消耗棋盘行动</span>
        </div>
        <div class="stats-grid">
          <div class="stat-card">
            <span class="status-label">公开线索</span>
            <strong>${stats.shares} 次</strong>
          </div>
          <div class="stat-card">
            <span class="status-label">故障</span>
            <strong>${stats.faults} 次</strong>
          </div>
          <div class="stat-card">
            <span class="status-label">棋盘行动</span>
            <strong>${stats.actionsBySeat.reduce((sum, count) => sum + count, 0)} 次</strong>
          </div>
        </div>
        <p class="meta-line">每人棋盘行动：${stats.actionsBySeat.map((count, index) => `玩家 ${index + 1} ${count} 次`).join(" · ")}</p>
        <p class="meta-line">行动类型：${typeSummary || "无"}</p>
      </section>

      <section class="panel" aria-labelledby="clues-review-title">
        <div class="panel-head">
          <h2 id="clues-review-title">全部线索</h2>
          <span class="muted">结算后公开，用于复盘</span>
        </div>
        ${[0, 1]
          .map((seat) => {
            const clues = outcome.clues.filter(
              (clue) => clue.ownerSeat === seat,
            );
            return `
            <div class="clue-review-group">
              <h3>玩家 ${seat + 1} 的线索</h3>
              <ul class="clue-list clue-list--compact">
                ${clues
                  .map(
                    (clue) => `
                  <li>
                    <span class="clue-state ${clue.shared ? "is-shared" : ""}">${clue.shared ? "已公开" : "未公开"}</span>
                    <span>${esc(clue.text)}</span>
                  </li>
                `,
                  )
                  .join("")}
              </ul>
            </div>
          `;
          })
          .join("")}
      </section>

      <section class="panel" aria-labelledby="full-log-title">
        <div class="panel-head">
          <h2 id="full-log-title">完整行动日志</h2>
          <span class="muted">${game.actionLog.length} 条</span>
        </div>
        <ol class="log log--full" aria-label="完整行动日志">
          ${game.actionLog
            .map(
              (entry) => `
            <li>
              <span class="log-meta">第 ${entry.round} 回合 · ${entry.seat === null ? "系统" : `玩家 ${entry.seat + 1}`}</span>
              <span>${esc(entry.text)}</span>
            </li>
          `,
            )
            .join("")}
        </ol>
      </section>
    </div>
  `;
}

/* ------------------------------------------------------------------ */
/* 交互                                                                */
/* ------------------------------------------------------------------ */

function renderWithFocus(selector) {
  const y = window.scrollY;
  render();
  window.requestAnimationFrame(() => {
    window.scrollTo(0, y);
    const element = document.querySelector(selector);
    if (element) element.focus({ preventScroll: true });
  });
}

function focusAfterTransition() {
  render();
  window.requestAnimationFrame(() => {
    const turn = document.getElementById("turn-panel");
    if (turn) {
      turn.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    }
    const ack = document.querySelector("[data-action='ack-handoff']");
    if (ack) ack.focus({ preventScroll: true });
  });
}

function submitAction(action) {
  const seat = currentSeat();
  if (seat === null) return;
  const result = applyAction(state.game, seat, action);
  if (!result.ok) {
    state.error = result.error.message;
    render();
    window.requestAnimationFrame(() => {
      const banner = document.getElementById("error-banner");
      if (banner) banner.focus();
    });
    return;
  }
  state.game = result.state;
  state.handoffAckSeat = null;
  state.selectedAction = null;
  state.error = "";
  state.notice = "";
  if (state.game.phase === "finished") {
    render();
    window.scrollTo(0, 0);
    window.requestAnimationFrame(() => {
      document.getElementById("settlement-title")?.focus();
    });
    return;
  }
  focusAfterTransition();
}

function selectAction(kind) {
  state.selectedAction = kind;
  state.error = "";
  renderWithFocus("#action-form select, #action-form button");
}

function cancelAction() {
  state.selectedAction = null;
  state.error = "";
  renderWithFocus("[data-action='select-action']");
}

function acknowledgeHandoff() {
  const seat = currentSeat();
  if (seat === null) return;
  state.handoffAckSeat = seat;
  state.error = "";
  renderWithFocus(
    "[data-action='reveal'], [data-action='skip-comm'], [data-action='select-action'], #action-form select, #action-form button",
  );
}

function newSeed() {
  if (!window.confirm("换新 seed 会丢失当前进度，继续？")) return;
  start(makeSeed());
}

function restartSameSeed() {
  if (!window.confirm("同 seed 重开会丢失当前进度，继续？")) return;
  start(state.seed);
}

async function copySeed() {
  try {
    await navigator.clipboard.writeText(state.seed);
    state.notice = `seed 已复制：${state.seed}`;
  } catch {
    state.notice = `复制失败，请手动选择 seed：${state.seed}`;
  }
  renderBanners();
}

function showFatalError(message) {
  const app = document.getElementById("app");
  if (!app) return;
  app.innerHTML = `
    <section class="panel fatal" role="alert">
      <h2>页面无法继续</h2>
      <p>${esc(message)}</p>
      <div class="form-actions">
        <button type="button" class="primary" data-action="reload">重新加载</button>
        <button type="button" data-action="new-seed">换新 seed</button>
      </div>
    </section>
  `;
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  switch (button.dataset.action) {
    case "ack-handoff":
      acknowledgeHandoff();
      break;
    case "select-action":
      selectAction(button.dataset.kind);
      break;
    case "cancel-action":
      cancelAction();
      break;
    case "reveal":
      submitAction({
        type: "reveal",
        payload: { clueId: button.dataset.clueId },
      });
      break;
    case "skip-comm":
      submitAction({ type: "skipComm" });
      break;
    case "new-seed":
      newSeed();
      break;
    case "restart-same-seed":
      restartSameSeed();
      break;
    case "copy-seed":
      copySeed();
      break;
    case "reload":
      window.location.reload();
      break;
    default:
      break;
  }
});

document.addEventListener("submit", (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const formData = new FormData(form);
  const kind = form.dataset.form;
  let action = null;
  if (kind === "mark") {
    const [zone, cell] = String(formData.get("cell") ?? "")
      .split(":")
      .map(Number);
    if (!Number.isInteger(zone) || !Number.isInteger(cell)) {
      state.error = "请选择有效的目标格。";
      renderBanners();
      return;
    }
    action = { type: "mark", payload: { zone, cell } };
  } else if (kind === "place") {
    const zone = Number(formData.get("zone"));
    if (!Number.isInteger(zone)) {
      state.error = "请选择有效的目标区。";
      renderBanners();
      return;
    }
    action = {
      type: "place",
      payload: { module: String(formData.get("module") ?? ""), zone },
    };
  } else if (kind === "rotate") {
    action = {
      type: "rotate",
      payload: { module: String(formData.get("module") ?? "") },
    };
  } else if (kind === "swap") {
    action = {
      type: "swap",
      payload: {
        a: String(formData.get("a") ?? ""),
        b: String(formData.get("b") ?? ""),
      },
    };
  } else if (kind === "repair") {
    const target = String(formData.get("target") ?? "");
    if (target.startsWith("leak:")) {
      const [, row, col] = target.split(":").map(Number);
      action = { type: "repair", payload: { target: "leak", row, col } };
    } else {
      action = { type: "repair", payload: { target: "pressure" } };
    }
  } else if (kind === "pass") {
    action = { type: "pass" };
  }
  if (action) submitAction(action);
});

function updateOffline() {
  const banner = document.getElementById("offline-banner");
  if (!banner) return;
  banner.hidden = navigator.onLine;
}

function init() {
  updateOffline();
  window.addEventListener("online", updateOffline);
  window.addEventListener("offline", updateOffline);
  window.addEventListener("error", () => {
    showFatalError("页面脚本出错。请刷新重试。");
  });
  window.addEventListener("unhandledrejection", () => {
    showFatalError("页面脚本出错。请刷新重试。");
  });
  try {
    start(readSeedFromUrl());
  } catch {
    showFatalError("无法生成空间站。请刷新重试，或换一个 seed。");
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
