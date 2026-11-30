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
