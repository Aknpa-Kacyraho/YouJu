/**
 * 规则语义版本与构建身份。
 *
 * RULES_VERSION：游戏规则语义版本，写入存档。
 * BUILD_ID / CONTENT_HASH：构建身份，部署时校验前后端一致；不代表存档规则版本。
 */
export const RULES_VERSION = "3.0.0";
export const BUILD_ID = "dev";
export const CONTENT_HASH = "dev";
