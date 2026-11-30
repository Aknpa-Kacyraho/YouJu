import { z } from "zod";
import { AppError } from "@/lib/errors";
import type { AnyPersistentGameDefinition } from "@/games/persistent-contract";
import { getPersistentGameDefinition } from "@/games/persistent-registry";

const fixedConfigSchema = z
  .object({
    rulesVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  })
  .passthrough();

export interface FixedRulesDefinition {
  definition: AnyPersistentGameDefinition;
  rulesVersion: number;
}

/**
 * 结算只使用创建 Game 时固化的规则版本。
 * 注册表当前定义只能用于验证兼容性，不能把老游戏静默升级到新规则。
 */
export function getFixedRulesDefinition(input: {
  gameType: string;
  config: unknown;
  schemaVersion: number;
}): FixedRulesDefinition {
  const parsed = fixedConfigSchema.safeParse(input.config);
  if (!parsed.success) {
    throw new AppError(
      "GAME_VERSION_UNSUPPORTED",
      409,
      "该游戏没有可用的固化规则版本，无法结算",
    );
  }

  let definition: AnyPersistentGameDefinition;
  try {
    definition = getPersistentGameDefinition(input.gameType);
  } catch {
    throw new AppError(
      "GAME_VERSION_UNSUPPORTED",
      409,
      "当前服务端不支持该游戏类型",
    );
  }

  const rulesVersion = parsed.data.rulesVersion;
  if (definition.rulesVersion !== rulesVersion) {
    throw new AppError(
      "GAME_VERSION_UNSUPPORTED",
      409,
      "当前服务端不支持该游戏规则版本",
    );
  }
  if (definition.stateVersion !== input.schemaVersion) {
    throw new AppError(
      "GAME_VERSION_UNSUPPORTED",
      409,
      "当前服务端不支持该游戏状态版本",
    );
  }

  return { definition, rulesVersion };
}
