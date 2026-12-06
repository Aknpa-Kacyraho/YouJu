export const GAME_LIMITS = {
  startPerMinute: 10,
  rematchPerMinute: 5,
  viewPerMinute: 120,
  actionsPer10Seconds: 30,
  maxPayloadBytes: 64 * 1024,
  maxConnectionsPerUser: 2,
  maxConnectionsPerGame: 100,
  maxConnectionsTotal: 500,
} as const;

/** 快速对局生命周期清理：单实例内执行，所有时间均为服务端时间。 */
export const GAME_LIFECYCLE = {
  scanIntervalMs: 60_000,
  startupGraceMs: 2 * 60_000,
  allOfflineGraceMs: 5 * 60_000,
  playerOfflineGraceMs: 5 * 60_000,
  staleActivityMs: 60 * 60_000,
} as const;
