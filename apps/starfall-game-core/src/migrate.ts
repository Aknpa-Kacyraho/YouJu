import type { SaveState } from "./types";
import { ensureBannerSave } from "./economy";
import { RULES_VERSION } from "./version";

/**
 * 把 v2 存档迁移到 v3。
 *
 * 只改结构与版本，不修复经济数值；导入接口另行清空探索积分。
 * 不修改入参。
 */
export function migrateSave(raw: unknown, now = Date.now()): SaveState {
  if (!raw || typeof raw !== "object") {
    throw new Error("存档格式无效");
  }
  const source = raw as Record<string, unknown>;
  if (source.version === 3 && typeof source.lastSettledAt === "number") {
    return ensureBannerSave(source as unknown as SaveState);
  }
  if (source.version !== 2) {
    throw new Error("存档版本不兼容");
  }
  const { lastTickAt, ...rest } = source;
  const lastSettledAt =
    typeof lastTickAt === "number" && Number.isFinite(lastTickAt)
      ? lastTickAt
      : now;
  return ensureBannerSave({
    ...(rest as Omit<SaveState, "version" | "lastSettledAt" | "rulesVersion">),
    version: 3,
    rulesVersion:
      typeof source.rulesVersion === "string"
        ? source.rulesVersion
        : RULES_VERSION,
    lastSettledAt,
  });
}
