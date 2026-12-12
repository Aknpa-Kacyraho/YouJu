import { useEffect, useMemo, useRef, useState } from "react";
import { CHARACTER_BY_ID } from "../game/content";
import { formatNumber } from "../game/economy";
import {
  clearCloudSyncKey,
  cloudSaveEnabled,
  cloudSaveVersion,
  confirmCloudRotation,
  deleteCloudSave,
  fetchCloudHistory,
  fetchCloudSave,
  forgetRememberedSyncKey,
  getRememberedSyncKey,
  getSessionSyncKey,
  isCompatibleSave,
  isSyncKey,
  prepareCloudRotation,
  registerCloudSave,
  rememberSyncKey,
  restoreCloudSave,
  setSessionSyncKey,
  uploadCloudSave,
  verifyCloudChecksum,
  type CloudHistory,
  type CloudSaveData,
} from "../game/cloud-save";
import type { SaveState } from "../game/types";

type CloudMode =
  | "main"
  | "create"
  | "rotate"
  | "use"
  | "history"
  | "conflict";

interface ConflictState {
  currentRevision: number;
  cloud: CloudSaveData | null;
}

function summarize(save: SaveState) {
  const characters = save.characters ?? {};
  const girls = Object.keys(characters).filter(
    (id) =>
      characters[id]?.owned &&
      CHARACTER_BY_ID.get(id)?.rarity !== "R",
  ).length;
  const monsters = Object.keys(characters).filter(
    (id) =>
      characters[id]?.owned &&
      CHARACTER_BY_ID.get(id)?.rarity === "R",
  ).length;
  return `金币 ${formatNumber(save.gold ?? 0)} · 契约 ${save.contracts ?? 0} · 美少女 ${girls}/6 · 魔兽 ${monsters}/21`;
}

function formatTime(value: number | null | undefined) {
  if (!value) return "尚未同步";
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}

function maskKey(key: string) {
  return key ? `${key.slice(0, 6)}…${key.slice(-4)}` : "";
}

export function CloudSavePanel({
  save,
  onApplyCloud,
  onClose,
}: {
  save: SaveState;
  onApplyCloud: (
    cloud: SaveState,
    meta: CloudSaveData,
  ) => { ok: true } | { ok: false; error: string };
  onClose: () => void;
}) {
  const enabled = cloudSaveEnabled();
  const initialKey = getRememberedSyncKey() || getSessionSyncKey();
  const [syncKey, setSyncKey] = useState(initialKey);
  const [meta, setMeta] = useState<CloudSaveData | null>(null);
  const [mode, setMode] = useState<CloudMode>("main");
  const [newKey, setNewKey] = useState("");
  const [savedAck, setSavedAck] = useState(false);
  const [remember, setRemember] = useState(Boolean(getRememberedSyncKey()));
  const [inputKey, setInputKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<CloudHistory | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [integrityError, setIntegrityError] = useState("");
  const [incompatibleError, setIncompatibleError] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [rotationPending, setRotationPending] = useState(false);
  const [createAttempted, setCreateAttempted] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<() => void>(() => {});

  const localSummary = useMemo(() => summarize(save), [save]);
  const cloudSummary = needsRefresh
    ? "待重新读取"
    : meta?.save
      ? summarize(meta.save)
      : "云端还没有存档";
  const masked = maskKey(syncKey);

  function clearStoredKey() {
    clearCloudSyncKey();
    setSyncKey("");
    setMeta(null);
    setHistory(null);
    setShowKey(false);
    setIntegrityError("");
    setIncompatibleError("");
    setNeedsRefresh(false);
  }

  function adoptKey(key: string, rememberOnDevice: boolean) {
    setSyncKey(key);
    setSessionSyncKey(key);
    if (rememberOnDevice) rememberSyncKey(key);
    else forgetRememberedSyncKey();
    setRemember(rememberOnDevice);
  }

  async function validateCloud(data: CloudSaveData): Promise<string | null> {
    if (!data.save) return null;
    if (!isCompatibleSave(data.save)) {
      const version = cloudSaveVersion(data.save);
      return `云端存档版本 ${version ?? "未知"} 与当前游戏不兼容，请更新游戏后再下载。`;
    }
    const valid = await verifyCloudChecksum(data.save, data.checksum);
    if (!valid) {
      return "云端存档完整性校验失败，已禁止下载。请改用历史版本或联系维护者。";
    }
    return null;
  }

  async function connect(key: string, rememberOnDevice: boolean) {
    if (!isSyncKey(key)) {
      setError("同步码格式不正确");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    setIntegrityError("");
    setIncompatibleError("");
    const result = await fetchCloudSave(key);
    if (!result.ok) {
      setBusy(false);
      setError(result.error.message);
      if (result.status === 401) clearStoredKey();
      return;
    }
    adoptKey(key, rememberOnDevice);
    setMeta(result.data);
    setNeedsRefresh(false);
    setMode("main");
    const problem = await validateCloud(result.data);
    setBusy(false);
    if (problem) {
      setError(problem);
      if (problem.includes("版本")) setIncompatibleError(problem);
      else setIntegrityError(problem);
      return;
    }
    setMessage(
      result.data.save
        ? `已连接云端 v${result.data.revision}`
        : "已连接，云端还没有存档",
    );
  }

  useEffect(() => {
    if (!enabled || !initialKey) return;
    void connect(initialKey, Boolean(getRememberedSyncKey()));
    // 只在打开面板时自动连接一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleClose() {
    if (busy) {
      if (!window.confirm("云存档操作正在进行，关闭不会取消请求。确定关闭？")) {
        return;
      }
    }
    if (mode === "rotate" && newKey && rotationPending) {
      if (
        !window.confirm(
          "新同步码尚未确认启用，关闭后旧同步码仍然有效。确定关闭？",
        )
      ) {
        return;
      }
    }
    if (mode === "create" && newKey && !meta?.save) {
      if (
        !window.confirm(
          createAttempted
            ? "同步码尚未确认保存，且上次上传结果未知。\n关闭后云存档仍然保留，请务必保存好同步码。\n\n确定关闭？"
            : "同步码尚未保存。关闭后，这个空云存档将无法再访问。\n\n确定关闭？",
        )
      ) {
        return;
      }
      if (!createAttempted) void deleteCloudSave(newKey);
    }
    onClose();
  }

  closeRef.current = handleClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = dialogRef.current;
    if (!node) return;
    const focusables = () =>
      [
        ...node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.offsetParent !== null);
    focusables()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof Node && !node.contains(target)) {
        focusables()[0]?.focus();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("focusin", onFocusIn);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, []);

  async function handleCreate() {
    setBusy(true);
    setError("");
    setMessage("");
    const result = await registerCloudSave();
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setNewKey(result.data.syncKey);
    setSavedAck(false);
    setRotationPending(false);
    setCreateAttempted(false);
    setMode("create");
  }

  async function handleCreateUpload() {
    if (!newKey || !savedAck) return;
    setCreateAttempted(true);
    setBusy(true);
    setError("");
    const result = await uploadCloudSave(newKey, 0, save);
    if (!result.ok) {
      const ambiguous =
        result.error.code === "REVISION_CONFLICT" ||
        result.error.code === "NETWORK" ||
        result.error.code === "TIMEOUT";
      if (ambiguous) {
        const latest = await fetchCloudSave(newKey);
        if (latest.ok && (await verifyCloudChecksum(save, latest.data.checksum))) {
          setBusy(false);
          adoptKey(newKey, remember);
          setMeta(latest.data);
          setNewKey("");
          setMode("main");
          setIntegrityError("");
          setIncompatibleError("");
          setMessage(`云存档已创建并上传（v${latest.data.revision}）`);
          return;
        }
      }
      setBusy(false);
      setError(result.error.message);
      return;
    }
    setBusy(false);
    adoptKey(newKey, remember);
    setMeta({
      revision: result.data.revision,
      checksum: result.data.checksum,
      updatedAt: result.data.updatedAt,
      saveSize: JSON.stringify(save).length,
      save,
    });
    setNewKey("");
    setIntegrityError("");
    setIncompatibleError("");
    setMode("main");
    setMessage("云存档已创建并上传");
  }

  async function applyLatestAfterConflict(
    latest: CloudSaveData,
    attemptedSave: SaveState,
  ): Promise<boolean> {
    if (await verifyCloudChecksum(attemptedSave, latest.checksum)) {
      setMeta(latest);
      setConflict(null);
      setMode("main");
      setMessage(`上传已成功，云端为 v${latest.revision}`);
      return true;
    }
    const problem = await validateCloud(latest);
    setMeta(latest);
    setConflict({ currentRevision: latest.revision, cloud: latest });
    setMode("conflict");
    setMessage("");
    if (problem) {
      setError(problem);
      if (problem.includes("版本")) setIncompatibleError(problem);
      else setIntegrityError(problem);
    } else {
      setError("云端已在其他设备更新，两个存档都已保留，请选择如何处理。");
    }
    return false;
  }

  async function handleUpload() {
    if (!syncKey || !meta) return;
    const currentRevision = meta.revision;
    if (
      !window.confirm(
        meta.save
          ? `将用当前本地存档覆盖云端 v${currentRevision}。\n\n云端：${cloudSummary}\n本地：${localSummary}\n\n云端旧版本会保留在历史记录里。确定上传？`
          : `云端还没有存档。\n\n将上传：${localSummary}\n\n确定上传？`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    const result = await uploadCloudSave(syncKey, currentRevision, save);
    if (!result.ok) {
      if (
        result.error.code === "REVISION_CONFLICT" ||
        result.error.code === "NETWORK" ||
        result.error.code === "TIMEOUT"
      ) {
        const latest = await fetchCloudSave(syncKey);
        setBusy(false);
        if (latest.ok) {
          await applyLatestAfterConflict(latest.data, save);
        } else if (result.error.code === "REVISION_CONFLICT") {
          setMeta(null);
          setConflict({
            currentRevision:
              result.error.currentRevision ?? currentRevision,
            cloud: null,
          });
          setMode("conflict");
          setError("云端已更新，但读取最新版本失败，请重试。");
        } else {
          setError(result.error.message);
        }
        return;
      }
      setBusy(false);
      setError(result.error.message);
      return;
    }
    setBusy(false);
    setMeta({
      revision: result.data.revision,
      checksum: result.data.checksum,
      updatedAt: result.data.updatedAt,
      saveSize: JSON.stringify(save).length,
      save,
    });
    setIntegrityError("");
    setIncompatibleError("");
    setMode("main");
    setMessage(`已上传云端 v${result.data.revision}`);
  }

  async function downloadData(data: CloudSaveData) {
    if (!data.save) return;
    if (incompatibleError || integrityError) {
      setError(incompatibleError || integrityError);
      return;
    }
    setBusy(true);
    setError("");
    const problem = await validateCloud(data);
    if (problem) {
      setBusy(false);
      setError(problem);
      if (problem.includes("版本")) setIncompatibleError(problem);
      else setIntegrityError(problem);
      return;
    }
    const cloudText = summarize(data.save);
    if (
      !window.confirm(
        `将用云端 v${data.revision} 覆盖当前本地存档。\n\n云端：${cloudText}\n最后同步：${formatTime(data.updatedAt)}\n\n本地：${localSummary}\n\n下载前会先写本地备份；备份失败会中止。确定下载？`,
      )
    ) {
      setBusy(false);
      return;
    }
    const result = onApplyCloud(data.save, data);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
  }

  async function handleHistory() {
    if (!syncKey) return;
    setBusy(true);
    setError("");
    const result = await fetchCloudHistory(syncKey);
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setHistory(result.data);
    setMode("history");
  }

  async function handleRestore(sourceRevision: number) {
    if (!syncKey || !meta) return;
    if (
      !window.confirm(
        `把云端恢复到 v${sourceRevision}？\n当前云端 v${meta.revision} 会保留在历史记录里。\n恢复后还需要下载，才会应用到本地。`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    const result = await restoreCloudSave(
      syncKey,
      sourceRevision,
      meta.revision,
    );
    if (!result.ok) {
      if (result.error.code === "REVISION_CONFLICT") {
        const latest = await fetchCloudSave(syncKey);
        setBusy(false);
        if (latest.ok) {
          setMeta(latest.data);
          setConflict({
            currentRevision: latest.data.revision,
            cloud: latest.data,
          });
        } else {
          setConflict({
            currentRevision:
              result.error.currentRevision ?? meta.revision,
            cloud: null,
          });
        }
        setMode("conflict");
        setError("云端版本已变化，请重新选择。");
        return;
      }
      setBusy(false);
      setError(result.error.message);
      return;
    }
    setMeta(null);
    setNeedsRefresh(true);
    const latest = await fetchCloudSave(syncKey);
    setBusy(false);
    if (!latest.ok) {
      setMode("main");
      setError(
        `云端已恢复到 v${result.data.revision}，但读取最新状态失败。请点“重新读取云端状态”；确认前不要上传。`,
      );
      return;
    }
    setMeta(latest.data);
    setNeedsRefresh(false);
    const problem = await validateCloud(latest.data);
    setIntegrityError(problem && !problem.includes("版本") ? problem : "");
    setIncompatibleError(problem?.includes("版本") ? problem : "");
    if (problem) {
      setError(problem);
      return;
    }
    setMode("main");
    setMessage(`云端已恢复到 v${result.data.revision}，下载后应用到本地`);
  }

  async function handlePrepareRotate() {
    if (!syncKey) return;
    if (
      !window.confirm(
        "将生成新的同步码。\n在确认启用之前，旧同步码仍然有效。\n\n继续？",
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    const result = await prepareCloudRotation(syncKey);
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setNewKey(result.data.syncKey);
    setSavedAck(false);
    setRotationPending(true);
    setMode("rotate");
    setMessage("新同步码已生成；确认保存后才会启用。");
  }

  async function reconcileRotation() {
    const check = await fetchCloudSave(newKey);
    if (check.ok) {
      adoptKey(newKey, remember);
      setMeta(check.data);
      setNewKey("");
      setRotationPending(false);
      setMode("main");
      setMessage("新同步码已启用，旧码已失效");
      return true;
    }
    if (check.status === 401) {
      setError("确认结果未知：旧同步码仍可继续使用，请重试确认。");
      return false;
    }
    setError(check.error.message);
    return false;
  }

  async function handleConfirmRotate() {
    if (!syncKey || !newKey || !savedAck || !rotationPending) return;
    setBusy(true);
    setError("");
    const result = await confirmCloudRotation(syncKey, newKey);
    setBusy(false);
    if (result.ok) {
      adoptKey(newKey, remember);
      setNewKey("");
      setRotationPending(false);
      setMode("main");
      setMessage("新同步码已启用，旧码已失效");
      return;
    }
    if (result.error.code === "ROTATION_EXPIRED") {
      setNewKey("");
      setRotationPending(false);
      setMode("main");
      setError("新同步码已过期；旧同步码仍然有效，请重新更换。");
      return;
    }
    if (
      result.error.code === "NETWORK" ||
      result.error.code === "TIMEOUT"
    ) {
      await reconcileRotation();
      return;
    }
    if (result.status === 401) {
      await reconcileRotation();
      return;
    }
    setError(result.error.message);
  }

  async function handleUseKey() {
    await connect(inputKey.trim(), remember);
  }

  async function handleDelete() {
    if (!syncKey) return;
    const phrase = window.prompt(
      "将永久删除在线云存档和在线历史版本，无法恢复。\n本地存档不受影响。\n服务端每日备份最多保留 30 天，不会被立即清除。\n\n请输入“删除云存档”确认：",
    );
    if (phrase !== "删除云存档") return;
    setBusy(true);
    setError("");
    const result = await deleteCloudSave(syncKey);
    setBusy(false);
    if (!result.ok) {
      if (result.status === 401) {
        clearStoredKey();
        setMode("main");
        setError(
          "同步码已失效，无法确认云端是否已删除。已清除本机凭证；请用最新同步码重新连接后检查。",
        );
        return;
      }
      setError(result.error.message);
      return;
    }
    clearStoredKey();
    setMode("main");
    setMessage(
      result.data.deleted ? "云端存档已删除" : "云端存档已不存在",
    );
  }

  function handleForget() {
    if (
      !window.confirm(
        "仅忘记此设备的同步码，云端存档仍然保留。\n之后需要重新输入同步码才能访问。",
      )
    ) {
      return;
    }
    clearStoredKey();
    setMode("main");
    setMessage("已忘记此设备的同步码");
  }

  function copyKey() {
    const key = newKey || syncKey;
    if (!navigator.clipboard) {
      setError("请手动选择同步码复制");
      return;
    }
    void navigator.clipboard
      .writeText(key)
      .then(() => setMessage("同步码已复制"))
      .catch(() => setError("复制失败，请手动选择"));
  }

  function downloadKey() {
    const key = newKey || syncKey;
    const text = `\uFEFF星渡公会云存档同步码\n\n${key}\n\n请妥善保管。丢失后无法找回，也不要分享给其他人。\n生成时间：${new Date().toLocaleString("zh-CN", { hour12: false })}\n`;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "starfall-cloud-sync-key.txt";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("同步码文件已下载");
  }

  async function handleRetryConflict() {
    if (!syncKey) return;
    setBusy(true);
    setError("");
    const latest = await fetchCloudSave(syncKey);
    setBusy(false);
    if (!latest.ok) {
      setError(latest.error.message);
      return;
    }
    if (await verifyCloudChecksum(save, latest.data.checksum)) {
      setMeta(latest.data);
      setConflict(null);
      setIntegrityError("");
      setIncompatibleError("");
      setMode("main");
      setMessage(`上传已成功，云端为 v${latest.data.revision}`);
      return;
    }
    const problem = await validateCloud(latest.data);
    setMeta(latest.data);
    setConflict({
      currentRevision: latest.data.revision,
      cloud: latest.data,
    });
    if (problem) {
      setError(problem);
      if (problem.includes("版本")) setIncompatibleError(problem);
      else setIntegrityError(problem);
    } else {
      setError("已读取最新云端版本，请选择如何处理。");
    }
  }

  async function handleOverwriteConflict() {
    if (!syncKey || !conflict?.cloud) return;
    if (
      !window.confirm(
        `将用当前本地存档覆盖云端 v${conflict.cloud.revision}。\n\n云端旧版本会保留在历史记录里。确定吗？`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    const result = await uploadCloudSave(
      syncKey,
      conflict.cloud.revision,
      save,
    );
    setBusy(false);
    if (!result.ok) {
      if (
        result.error.code === "REVISION_CONFLICT" ||
        result.error.code === "NETWORK" ||
        result.error.code === "TIMEOUT"
      ) {
        await handleRetryConflict();
        return;
      }
      setError(result.error.message);
      return;
    }
    setMeta({
      revision: result.data.revision,
      checksum: result.data.checksum,
      updatedAt: result.data.updatedAt,
      saveSize: JSON.stringify(save).length,
      save,
    });
    setIntegrityError("");
    setIncompatibleError("");
    setConflict(null);
    setMode("main");
    setMessage(`已用本地存档覆盖云端 v${result.data.revision}`);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-save-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="gold-frame max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-panel p-6 outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] tracking-[0.35em] text-gold/55">
              云存档
            </p>
            <h2
              id="cloud-save-title"
              className="mt-1 font-display text-2xl text-gold"
            >
              跨设备同步
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="min-h-11 rounded-lg px-3 text-xs text-parchment/50 hover:text-parchment"
          >
            关闭
          </button>
        </div>

        {!enabled ? (
          <p className="mt-4 rounded-xl border border-gold/15 bg-ink/40 px-3 py-3 text-[11px] leading-6 text-parchment/45">
            云存档服务未配置。当前游戏仍可正常本地游玩和导出存档码。
          </p>
        ) : (
          <>
            {(message || error) && (
              <p
                className={`mt-3 rounded-xl px-3 py-2 text-[10px] leading-5 ${
                  error
                    ? "border border-red-400/20 bg-red-400/5 text-red-200/80"
                    : "border border-moss/20 bg-moss/5 text-moss/80"
                }`}
              >
                {error || message}
              </p>
            )}

            {(mode === "create" || mode === "rotate") && newKey ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-gold/30 bg-gold/8 p-3">
                  <p className="text-[11px] text-gold">
                    {mode === "create"
                      ? "同步码只显示这一次，请立即保存"
                      : "新同步码只显示这一次，确认前旧码仍然有效"}
                  </p>
                  <textarea
                    readOnly
                    value={newKey}
                    rows={3}
                    className="mt-2 w-full resize-none rounded-lg border border-gold/20 bg-ink/70 p-2 font-mono text-[11px] text-parchment/80"
                  />
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={copyKey}
                      className="min-h-11 flex-1 rounded-lg border border-gold/25 bg-gold/10 text-[10px] text-gold"
                    >
                      复制同步码
                    </button>
                    <button
                      type="button"
                      onClick={downloadKey}
                      className="min-h-11 flex-1 rounded-lg border border-gold/25 bg-gold/5 text-[10px] text-gold/80"
                    >
                      下载凭证
                    </button>
                  </div>
                </div>
                <label className="flex items-start gap-2 text-[10px] leading-5 text-parchment/50">
                  <input
                    type="checkbox"
                    checked={savedAck}
                    onChange={(event) => setSavedAck(event.target.checked)}
                    className="mt-1"
                  />
                  我已保存同步码，知道丢失后无法找回，也不会分享给别人。
                </label>
                <label className="flex items-center gap-2 text-[10px] text-parchment/45">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  在此设备记住同步码
                </label>
                {mode === "create" ? (
                  <button
                    type="button"
                    disabled={!savedAck || busy}
                    onClick={handleCreateUpload}
                    className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold disabled:opacity-35"
                  >
                    {busy ? "上传中…" : "上传当前本地存档"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!savedAck || busy || !rotationPending}
                    onClick={handleConfirmRotate}
                    className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold disabled:opacity-35"
                  >
                    {busy ? "确认中…" : "确认启用新同步码"}
                  </button>
                )}
                {mode === "rotate" && (
                  <p className="text-[9px] leading-5 text-parchment/30">
                    现在关闭不会影响旧同步码；只有点击“确认启用”后旧码才会失效。
                  </p>
                )}
              </div>
            ) : mode === "history" && history ? (
              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  onClick={() => setMode("main")}
                  className="min-h-11 text-[10px] text-gold/70"
                >
                  ← 返回云存档
                </button>
                <p className="text-[10px] text-parchment/45">
                  当前版本 v{history.current.revision} ·{" "}
                  {formatTime(history.current.updatedAt)}
                </p>
                {history.history.length === 0 ? (
                  <p className="rounded-xl bg-ink/40 px-3 py-3 text-[10px] text-parchment/35">
                    还没有历史版本。成功上传一次后，旧版本会保留在这里。
                  </p>
                ) : (
                  history.history.map((entry) => (
                    <div
                      key={entry.revision}
                      className="flex items-center justify-between gap-2 rounded-xl border border-gold/10 bg-ink/40 px-3 py-2"
                    >
                      <div>
                        <p className="text-[11px] text-parchment/70">
                          云端 v{entry.revision}
                        </p>
                        <p className="text-[9px] text-parchment/35">
                          {formatTime(entry.savedAt)} ·{" "}
                          {Math.ceil(entry.saveSize / 1024)} KB
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy || !meta || needsRefresh}
                        onClick={() => handleRestore(entry.revision)}
                        className="min-h-11 rounded-lg border border-gold/25 px-3 text-[9px] text-gold/80 disabled:opacity-35"
                      >
                        恢复此版本
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : mode === "conflict" && conflict ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-red-400/20 bg-red-400/5 px-3 py-3 text-[11px] leading-6 text-red-200/80">
                  存档版本冲突：云端已经更新到 v{conflict.currentRevision}。
                  两个存档都已保留，不会自动覆盖。
                </div>
                <div className="grid gap-2 text-[10px]">
                  <div className="rounded-xl bg-ink/40 px-3 py-2">
                    <p className="text-parchment/35">本地存档</p>
                    <p className="mt-1 text-parchment/70">{localSummary}</p>
                  </div>
                  <div className="rounded-xl bg-ink/40 px-3 py-2">
                    <p className="text-parchment/35">云端存档</p>
                    <p className="mt-1 text-parchment/70">
                      {conflict.cloud?.save
                        ? summarize(conflict.cloud.save)
                        : "读取失败"}
                    </p>
                    {conflict.cloud && (
                      <p className="mt-1 text-[9px] text-parchment/30">
                        最后同步：{formatTime(conflict.cloud.updatedAt)}
                      </p>
                    )}
                  </div>
                </div>
                {!conflict.cloud ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRetryConflict}
                    className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm text-gold disabled:opacity-35"
                  >
                    {busy ? "读取中…" : "重新读取最新云端存档"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={
                        busy ||
                        !conflict.cloud.save ||
                        Boolean(incompatibleError) ||
                        Boolean(integrityError)
                      }
                      onClick={() => downloadData(conflict.cloud!)}
                      className="min-h-11 w-full rounded-xl border border-moss/30 bg-moss/10 text-sm text-moss disabled:opacity-35"
                    >
                      下载云端存档（先备份本地）
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleOverwriteConflict}
                      className="min-h-11 w-full rounded-xl border border-gold/25 bg-gold/5 text-sm text-gold disabled:opacity-35"
                    >
                      用本地存档覆盖云端
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConflict(null);
                    setMode("main");
                  }}
                  className="min-h-11 w-full text-[10px] text-parchment/40"
                >
                  取消
                </button>
              </div>
            ) : mode === "use" ? (
              <div className="mt-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setMode("main")}
                  className="min-h-11 text-[10px] text-gold/70"
                >
                  ← 返回
                </button>
                <p className="text-[11px] leading-6 text-parchment/50">
                  输入你在旧设备保存的同步码。同步码只用于访问云存档，不是游局密码。
                </p>
                <input
                  value={inputKey}
                  onChange={(event) => setInputKey(event.target.value)}
                  placeholder="粘贴 43 位同步码"
                  className="min-h-11 w-full rounded-xl border border-gold/20 bg-ink/70 px-3 font-mono text-[11px] text-parchment/80 outline-none placeholder:text-parchment/20"
                />
                <label className="flex items-center gap-2 text-[10px] text-parchment/45">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  在此设备记住同步码
                </label>
                <button
                  type="button"
                  disabled={busy || !inputKey.trim()}
                  onClick={handleUseKey}
                  className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm text-gold disabled:opacity-35"
                >
                  {busy ? "连接中…" : "连接云存档"}
                </button>
              </div>
            ) : !syncKey ? (
              <div className="mt-4 space-y-3">
                <p className="text-[11px] leading-6 text-parchment/50">
                  云存档用于跨设备备份。本地存档仍是主存档；云端不会自动覆盖本地。
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreate}
                  className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold disabled:opacity-35"
                >
                  {busy ? "创建中…" : "创建新的云存档"}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("use")}
                  className="min-h-11 w-full rounded-xl border border-gold/20 bg-ink/40 text-sm text-parchment/60"
                >
                  使用已有同步码
                </button>
                <p className="text-[9px] leading-5 text-parchment/30">
                  同步码丢失后无法找回；不会上传到游局账号，也不需要登录。
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-moss/20 bg-moss/5 px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] text-moss/80">已连接云存档</p>
                      <p className="mt-1 break-all font-mono text-[10px] text-parchment/45">
                        {showKey ? syncKey : masked}
                      </p>
                    </div>
                    <span className="text-[10px] text-parchment/35">
                      {needsRefresh
                        ? "待刷新"
                        : meta
                          ? `v${meta.revision}`
                          : "读取中…"}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setShowKey((value) => !value)}
                      className="min-h-11 rounded-lg border border-gold/15 px-3 text-[10px] text-parchment/50"
                    >
                      {showKey ? "隐藏同步码" : "查看同步码"}
                    </button>
                    {showKey && (
                      <>
                        <button
                          type="button"
                          onClick={copyKey}
                          className="min-h-11 rounded-lg border border-gold/15 px-3 text-[10px] text-parchment/50"
                        >
                          复制
                        </button>
                        <button
                          type="button"
                          onClick={downloadKey}
                          className="min-h-11 rounded-lg border border-gold/15 px-3 text-[10px] text-parchment/50"
                        >
                          下载凭证
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="grid gap-2 text-[10px]">
                  <div className="rounded-xl bg-ink/40 px-3 py-2">
                    <p className="text-parchment/35">本地存档</p>
                    <p className="mt-1 text-parchment/70">{localSummary}</p>
                    <p className="mt-1 text-[9px] text-parchment/30">
                      最后操作：{formatTime(save.lastClickAt)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-ink/40 px-3 py-2">
                    <p className="text-parchment/35">云端存档</p>
                    <p className="mt-1 text-parchment/70">{cloudSummary}</p>
                    <p className="mt-1 text-[9px] text-parchment/30">
                      最后同步：{formatTime(meta?.updatedAt)}
                    </p>
                  </div>
                </div>
                {incompatibleError && (
                  <p className="rounded-xl border border-red-400/20 bg-red-400/5 px-3 py-2 text-[10px] leading-5 text-red-200/80">
                    {incompatibleError}
                  </p>
                )}
                {integrityError && (
                  <p className="rounded-xl border border-red-400/20 bg-red-400/5 px-3 py-2 text-[10px] leading-5 text-red-200/80">
                    {integrityError}
                  </p>
                )}
                {needsRefresh && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => connect(syncKey, remember)}
                    className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm text-gold disabled:opacity-35"
                  >
                    {busy ? "读取中…" : "重新读取云端状态"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || !meta || needsRefresh}
                  onClick={handleUpload}
                  className="min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold disabled:opacity-35"
                >
                  {busy ? "处理中…" : "上传当前本地存档"}
                </button>
                <button
                  type="button"
                  disabled={
                    busy ||
                    !meta?.save ||
                    needsRefresh ||
                    Boolean(incompatibleError) ||
                    Boolean(integrityError)
                  }
                  onClick={() => meta && downloadData(meta)}
                  className="min-h-11 w-full rounded-xl border border-moss/30 bg-moss/10 text-sm text-moss disabled:opacity-35"
                >
                  下载云端存档
                </button>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleHistory}
                    className="min-h-11 flex-1 rounded-lg border border-gold/15 text-[10px] text-parchment/50 disabled:opacity-35"
                  >
                    历史版本
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePrepareRotate}
                    className="min-h-11 flex-1 rounded-lg border border-gold/15 text-[10px] text-parchment/50 disabled:opacity-35"
                  >
                    更换同步码
                  </button>
                  <button
                    type="button"
                    onClick={handleForget}
                    className="min-h-11 flex-1 rounded-lg border border-gold/15 text-[10px] text-parchment/40"
                  >
                    忘记此设备
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="min-h-11 w-full rounded-lg border border-red-400/15 text-[10px] text-red-200/45 disabled:opacity-35"
                >
                  删除云端存档
                </button>
                <p className="text-[9px] leading-5 text-parchment/30">
                  上传/下载都需你手动确认；云端旧版本保留最近 5 份。
                  下载前会先写本地备份，备份失败会中止。
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
