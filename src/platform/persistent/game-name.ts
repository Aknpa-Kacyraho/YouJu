import { getPersistentGameDefinition } from "@/games/persistent-registry";

/**
 * 管理员页展示用名称；旧数据或未注册的类型回退到 gameType。
 */
export function persistentGameName(gameType: string): string {
  try {
    return getPersistentGameDefinition(gameType).meta.name;
  } catch {
    return gameType;
  }
}
