import type { AnyGameDefinition } from "@/games/contract";
import { AppError } from "@/lib/errors";

/**
 * 归档游戏保留代码、规则与历史对局，但不再允许创建新对局。
 * 测试环境显式豁免，便于继续验证引擎接线；生产构建里 NODE_ENV 为
 * production，因此生产与本地 dev 都会拦截。
 */
export function assertGameStartable(definition: AnyGameDefinition): void {
  if (
    definition.meta.tags.includes("archived") &&
    process.env.NODE_ENV !== "test"
  ) {
    throw new AppError(
      "GAME_ARCHIVED",
      410,
      "该游戏已归档，不能开始新对局",
    );
  }
}
