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
    status?: "LOBBY" | "CLOSED";
    hostId?: string;
  };
}

type RoomListener = {
  userId: string;
  listener: (event: RoomEvent) => void;
};

class RoomHub {
  private readonly rooms = new Map<string, Set<RoomListener>>();

  subscribe(
    code: string,
    userId: string,
    listener: (event: RoomEvent) => void,
  ): () => void {
    const entry: RoomListener = { userId, listener };
    let listeners = this.rooms.get(code);
    if (!listeners) {
      listeners = new Set();
      this.rooms.set(code, listeners);
    }
    listeners.add(entry);

    return () => {
      const current = this.rooms.get(code);
      if (!current) return;
      current.delete(entry);
      if (current.size === 0) this.rooms.delete(code);
    };
  }

  publish(code: string, event: RoomEvent): void {
    const listeners = this.rooms.get(code);
    if (!listeners) return;

    for (const entry of [...listeners]) {
      try {
        entry.listener(event);
      } catch {
        // 单个连接写失败不能阻塞其他订阅者；具体清理由 SSE 路由负责。
      }
    }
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
