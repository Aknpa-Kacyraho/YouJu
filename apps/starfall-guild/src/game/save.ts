import { createNewSave } from "./economy";
import { migrateSave } from "../../../starfall-game-core/src/migrate";
import type { SaveState } from "./types";

const SAVE_KEY = "starfall-guild.save.v3";
const V2_KEY = "starfall-guild.save.v2";
const LEGACY_KEY = "starfall-guild.save.v1";
const BACKUP_KEY = "starfall-guild.save.v2.backups";
const EXPORT_PREFIX = "SG3.";
const V2_EXPORT_PREFIX = "SG2.";
const LEGACY_EXPORT_PREFIX = "SG1.";

export function isSaveState(value: unknown): value is SaveState {
  if (!value || typeof value !== "object") return false;
  const save = value as Partial<SaveState>;
  return (
    save.version === 3 &&
    typeof save.gold === "number" &&
    Number.isFinite(save.gold) &&
    typeof save.contracts === "number" &&
    Number.isFinite(save.contracts) &&
    typeof save.memoryShards === "number" &&
    typeof save.lastSettledAt === "number" &&
    typeof save.lastClickAt === "number" &&
    typeof save.lastDailyAt === "number" &&
    typeof save.createdAt === "number" &&
    !!save.items &&
    typeof save.items === "object" &&
    !!save.characters &&
    typeof save.characters === "object" &&
    !!save.gacha &&
    typeof save.gacha === "object" &&
    !!save.stats &&
    typeof save.stats === "object"
  );
}

function migrateLegacy(raw: unknown): SaveState {
  const base = createNewSave();
  if (!raw || typeof raw !== "object") return base;
  const old = raw as Record<string, unknown>;
  return {
    ...base,
    gold: typeof old.gold === "number" ? old.gold : base.gold,
    items:
      old.items && typeof old.items === "object"
        ? (old.items as Record<string, number>)
        : {},
    lastSettledAt:
      typeof old.lastTickAt === "number"
        ? old.lastTickAt
        : typeof old.lastSettledAt === "number"
          ? old.lastSettledAt
          : base.lastSettledAt,
    lastClickAt:
      typeof old.lastClickAt === "number" ? old.lastClickAt : base.lastClickAt,
    createdAt:
      typeof old.createdAt === "number" ? old.createdAt : base.createdAt,
    stats:
      old.stats && typeof old.stats === "object"
        ? { ...base.stats, ...(old.stats as Record<string, number>) }
        : base.stats,
  };
}

export function loadSave(): SaveState {
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current) {
      const parsed: unknown = JSON.parse(current);
      if (isSaveState(parsed)) return parsed;
    }
    const v2 = localStorage.getItem(V2_KEY);
    if (v2) {
      const migrated = migrateSave(JSON.parse(v2));
      persistSave(migrated);
      localStorage.removeItem(V2_KEY);
      return migrated;
    }
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const parsed: unknown = JSON.parse(legacy);
      const migrated = migrateLegacy(parsed);
      persistSave(migrated);
      return migrated;
    }
    const backup = readBackups()[0];
    if (backup) {
      persistSave(backup.data);
      return backup.data;
    }
    return createNewSave();
  } catch {
    return createNewSave();
  }
}

export function persistSave(save: SaveState): boolean {
  try {
    const serialized = JSON.stringify(save);
    localStorage.setItem(SAVE_KEY, serialized);
    return localStorage.getItem(SAVE_KEY) === serialized;
  } catch {
    // 隐私模式/存储满时失败，调用方决定是否继续
    return false;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(V2_KEY);
    localStorage.removeItem(LEGACY_KEY);
    localStorage.removeItem(BACKUP_KEY);
  } catch {
    // ignore
  }
}

export type SaveBackupReason =
  | "autosave"
  | "import"
  | "reset"
  | "before-restore"
  | "cloud";

export interface SaveBackup {
  at: number;
  reason: SaveBackupReason;
  data: SaveState;
}

function readBackups(): SaveBackup[] {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: SaveBackup[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const backup = entry as Partial<SaveBackup>;
      if (typeof backup.at !== "number" || typeof backup.reason !== "string") {
        continue;
      }
      try {
        if (isSaveState(backup.data)) {
          result.push({ at: backup.at, reason: backup.reason, data: backup.data });
        } else if (
          backup.data &&
          typeof backup.data === "object" &&
          (backup.data as { version?: unknown }).version === 2
        ) {
          result.push({
            at: backup.at,
            reason: backup.reason,
            data: migrateSave(backup.data),
          });
        }
      } catch {
        // 跳过损坏的备份，不影响其他备份。
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function backupSave(
  save: SaveState,
  reason: SaveBackupReason,
): boolean {
  try {
    const current = readBackups();
    const serialized = JSON.stringify(save);
    if (current[0] && JSON.stringify(current[0].data) === serialized) {
      return true;
    }
    const next: SaveBackup[] = [
      { at: Date.now(), reason, data: save },
      ...current,
    ].slice(0, 3);
    const payload = JSON.stringify(next);
    localStorage.setItem(BACKUP_KEY, payload);
    return localStorage.getItem(BACKUP_KEY) === payload;
  } catch {
    // 隐私模式/存储满时失败，破坏性操作必须中止
    return false;
  }
}

export function maybeDailyBackup(save: SaveState): void {
  const backups = readBackups();
  const lastAuto = backups.find((entry) => entry.reason === "autosave");
  if (lastAuto && Date.now() - lastAuto.at < 24 * 60 * 60 * 1000) return;
  backupSave(save, "autosave");
}

export function listSaveBackups(): SaveBackup[] {
  return readBackups();
}

export function loadSaveBackup(index: number): SaveState | null {
  const backup = readBackups()[index];
  return backup ? backup.data : null;
}

function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value: string): string {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function exportSaveCode(save: SaveState): string {
  return EXPORT_PREFIX + encodeBase64(JSON.stringify(save));
}

export function importSaveCode(code: string): SaveState | null {
  try {
    const trimmed = code.trim();
    if (trimmed.startsWith(LEGACY_EXPORT_PREFIX)) {
      const json = decodeBase64(trimmed.slice(LEGACY_EXPORT_PREFIX.length));
      return migrateLegacy(JSON.parse(json));
    }
    if (trimmed.startsWith(V2_EXPORT_PREFIX)) {
      const json = decodeBase64(trimmed.slice(V2_EXPORT_PREFIX.length));
      return migrateSave(JSON.parse(json));
    }
    if (!trimmed.startsWith(EXPORT_PREFIX)) return null;
    const json = decodeBase64(trimmed.slice(EXPORT_PREFIX.length));
    const parsed: unknown = JSON.parse(json);
    return isSaveState(parsed) ? parsed : migrateSave(parsed);
  } catch {
    return null;
  }
}
