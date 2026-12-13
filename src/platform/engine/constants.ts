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
  /**
   * 轮询式对局没有 SSE 连接；最近一次读取对局的时间在窗口内也算在线。
   * 30 秒能容忍短暂网络抖动，同时让真正离开的玩家在宽限期后结束。
   */
  presenceTtlMs: 30_000,
  /**
   * 全员离线只说明已经没人看着这局，90 秒足够覆盖刷新和短暂断网；
   * 单个玩家离线仍保留 5 分钟，避免把队友的短暂掉线直接判负。
   */
  allOfflineGraceMs: 90_000,
  /**
   * 长线剧情只处理“全员离线”这一种情况；剧情阅读/切标签页可能停留较久，
   * 用 5 分钟宽限，避免把短暂离开误判成弃局。
   */
  dailyAllOfflineGraceMs: 5 * 60_000,
  playerOfflineGraceMs: 5 * 60_000,
  staleActivityMs: 60 * 60_000,
} as const;
