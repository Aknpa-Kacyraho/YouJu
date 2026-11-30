export const ROOM_STATUS = {
  LOBBY: "LOBBY",
  IN_GAME: "IN_GAME",
  FINISHED: "FINISHED",
  CLOSED: "CLOSED",
} as const;

export type RoomStatusValue = (typeof ROOM_STATUS)[keyof typeof ROOM_STATUS];

export const ROOM_LIMITS = {
  minPlayers: 2,
  maxPlayers: 20,
  maxNameLength: 30,
  maxMessageLength: 500,
  messagePageSize: 50,
  maxConnectionsPerUser: 2,
  maxConnectionsPerRoom: 50,
  maxConnectionsTotal: 500,
} as const;
