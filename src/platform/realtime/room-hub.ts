export type RoomEventType =
  | "room.updated"
  | "room.chat"
  | "room.chat.deleted"
  | "room.closed";

export interface RoomEvent {
  type: RoomEventType;
  data: {
    code: string;
    version?: number;
    messageId?: string;
    status?: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
    hostId?: string;
    gameId?: string;
  };
}

type RoomListener = {
  userId: string;
  sessionId: string;
  listener: (event: RoomEvent) => void;
  close: () => void;
  active: boolean;
};

class RoomHub {
  private readonly rooms = new Map<string, Set<RoomListener>>();

  subscribe(
    code: string,
    userId: string,
    sessionId: string,
    listener: (event: RoomEvent) => void,
    close: () => void = () => {},
  ): () => void {
    const entry: RoomListener = {
      userId,
      sessionId,
      listener,
      close,
      active: true,
    };
    let listeners = this.rooms.get(code);
    if (!listeners) {
      listeners = new Set();
      this.rooms.set(code, listeners);
    }
    listeners.add(entry);

    return () => {
      this.remove(code, entry, false);
    };
  }

  private remove(code: string, entry: RoomListener, notifyClose: boolean): boolean {
    if (!entry.active) return false;
    entry.active = false;

    const current = this.rooms.get(code);
    if (current) {
      current.delete(entry);
      if (current.size === 0) this.rooms.delete(code);
    }

    if (notifyClose) {
      try {
        entry.close();
      } catch {
        // 连接清理失败不能阻塞其他订阅者；SSE cancel 会兜底。
      }
    }
    return true;
  }

  publish(code: string, event: RoomEvent): void {
    const listeners = this.rooms.get(code);
    if (!listeners) return;

    for (const entry of [...listeners]) {
      if (!entry.active) continue;
      try {
        entry.listener(event);
      } catch {
        // 单个连接写失败不能阻塞其他订阅者；具体清理由 SSE 路由负责。
      }
    }
  }

  /** 移除某用户在指定房间的全部连接；用于离房。 */
  disconnectUser(code: string, userId: string): number {
    const listeners = this.rooms.get(code);
    if (!listeners) return 0;

    let disconnected = 0;
    for (const entry of [...listeners]) {
      if (entry.userId === userId && this.remove(code, entry, true)) {
        disconnected += 1;
      }
    }
    return disconnected;
  }

  /** 关闭某房间全部连接；用于房间关闭。 */
  disconnectRoom(code: string): number {
    const listeners = this.rooms.get(code);
    if (!listeners) return 0;

    let disconnected = 0;
    for (const entry of [...listeners]) {
      if (this.remove(code, entry, true)) disconnected += 1;
    }
    return disconnected;
  }

  /** 移除某用户在所有房间的连接；用于封禁。 */
  disconnectUserEverywhere(userId: string): number {
    let disconnected = 0;
    for (const code of [...this.rooms.keys()]) {
      disconnected += this.disconnectUser(code, userId);
    }
    return disconnected;
  }

  /** 移除指定 Session 在所有房间的连接；用于 Session 撤销。 */
  disconnectSession(sessionId: string): number {
    return this.disconnectSessions([sessionId]);
  }

  /** 批量移除指定 Session 的连接；未知/空 ID 不影响其他连接。 */
  disconnectSessions(sessionIds: Iterable<string>): number {
    const targets = new Set<string>();
    for (const sessionId of sessionIds) {
      if (sessionId) targets.add(sessionId);
    }
    if (targets.size === 0) return 0;

    let disconnected = 0;
    for (const code of [...this.rooms.keys()]) {
      const listeners = this.rooms.get(code);
      if (!listeners) continue;
      for (const entry of [...listeners]) {
        if (targets.has(entry.sessionId) && this.remove(code, entry, true)) {
          disconnected += 1;
        }
      }
    }
    return disconnected;
  }

  userConnectionCount(code: string, userId: string): number {
    const listeners = this.rooms.get(code);
    if (!listeners) return 0;
    let count = 0;
    for (const entry of listeners) {
      if (entry.userId === userId) count += 1;
    }
    return count;
  }

  roomConnectionCount(code: string): number {
    return this.rooms.get(code)?.size ?? 0;
  }

  totalConnectionCount(): number {
    let count = 0;
    for (const listeners of this.rooms.values()) count += listeners.size;
    return count;
  }
}

const globalForRoomHub = globalThis as unknown as {
  roomHub?: RoomHub;
};

export const roomHub = globalForRoomHub.roomHub ?? new RoomHub();

if (process.env.NODE_ENV !== "production") {
  globalForRoomHub.roomHub = roomHub;
}
