export type GameEvent =
  | {
      type: "game.updated";
      data: {
        gameId: string;
        revision: number;
        status: "ACTIVE" | "FINISHED";
      };
    }
  | {
      type: "day.updated";
      data: {
        gameId: string;
        dayNumber: number;
        status: "OPEN" | "LOCKED" | "SETTLING" | "SETTLED" | "PAUSED";
      };
    }
  | {
      type: "submission.progress";
      data: {
        gameId: string;
        dayNumber: number;
        submittedCount: number;
        participantCount: number;
      };
    };

type GameListener = {
  userId: string;
  sessionId: string;
  listener: (event: GameEvent) => void;
  close: () => void;
  active: boolean;
};

class GameHub {
  private readonly games = new Map<string, Set<GameListener>>();
  /** 轮询式对局没有 SSE；记录最近一次读取时间，作为在线判定依据。 */
  private readonly presence = new Map<string, Map<string, number>>();

  subscribe(
    gameId: string,
    userId: string,
    sessionId: string,
    listener: (event: GameEvent) => void,
    close: () => void = () => {},
  ): () => void {
    const entry: GameListener = {
      userId,
      sessionId,
      listener,
      close,
      active: true,
    };
    let listeners = this.games.get(gameId);
    if (!listeners) {
      listeners = new Set();
      this.games.set(gameId, listeners);
    }
    listeners.add(entry);

    return () => {
      this.remove(gameId, entry, false);
    };
  }

  private remove(gameId: string, entry: GameListener, notifyClose: boolean): boolean {
    if (!entry.active) return false;
    entry.active = false;

    const current = this.games.get(gameId);
    if (current) {
      current.delete(entry);
      if (current.size === 0) this.games.delete(gameId);
    }

    if (notifyClose) {
      try {
        entry.close();
      } catch {
        // SSE cancel 会兜底；这里不阻塞其他连接。
      }
    }
    return true;
  }

  publish(gameId: string, event: GameEvent): void {
    const listeners = this.games.get(gameId);
    if (!listeners) return;
    for (const entry of [...listeners]) {
      if (!entry.active) continue;
      try {
        entry.listener(event);
      } catch {
        // 单连接失败不阻塞其他订阅者。
      }
    }
  }

  /** 移除某用户在所有对局的连接；用于封禁。 */
  disconnectUserEverywhere(userId: string): number {
    let disconnected = 0;
    for (const gameId of [...this.games.keys()]) {
      const listeners = this.games.get(gameId);
      if (!listeners) continue;
      for (const entry of [...listeners]) {
        if (entry.userId === userId && this.remove(gameId, entry, true)) {
          disconnected += 1;
        }
      }
    }
    return disconnected;
  }

  /** 移除指定 Session 在所有对局的连接；用于 Session 撤销。 */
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
    for (const gameId of [...this.games.keys()]) {
      const listeners = this.games.get(gameId);
      if (!listeners) continue;
      for (const entry of [...listeners]) {
        if (targets.has(entry.sessionId) && this.remove(gameId, entry, true)) {
          disconnected += 1;
        }
      }
    }
    return disconnected;
  }

  userConnectionCount(gameId: string, userId: string): number {
    const listeners = this.games.get(gameId);
    if (!listeners) return 0;
    let count = 0;
    for (const entry of listeners) {
      if (entry.userId === userId) count += 1;
    }
    return count;
  }

  /** 记录玩家最近一次通过轮询读取对局的时间。 */
  touchPresence(gameId: string, userId: string, now = Date.now()): void {
    let players = this.presence.get(gameId);
    if (!players) {
      players = new Map();
      this.presence.set(gameId, players);
    }
    players.set(userId, now);
  }

  /** SSE 仍在连接，或最近 ttlMs 内轮询过对局，都算在线。 */
  isUserPresent(
    gameId: string,
    userId: string,
    now = Date.now(),
    ttlMs = 30_000,
  ): boolean {
    if (this.userConnectionCount(gameId, userId) > 0) return true;
    const seen = this.presence.get(gameId)?.get(userId);
    return seen !== undefined && now - seen <= ttlMs;
  }

  /** 清理过期 presence，避免内存长期累积。 */
  prunePresence(now = Date.now(), ttlMs = 30_000): void {
    for (const [gameId, players] of this.presence) {
      for (const [userId, seen] of players) {
        if (now - seen > ttlMs) players.delete(userId);
      }
      if (players.size === 0) this.presence.delete(gameId);
    }
  }

  /** 仅测试用：清空轮询 presence。 */
  resetPresenceForTests(): void {
    this.presence.clear();
  }

  roomConnectionCount(gameId: string): number {
    return this.games.get(gameId)?.size ?? 0;
  }

  totalConnectionCount(): number {
    let count = 0;
    for (const listeners of this.games.values()) count += listeners.size;
    return count;
  }
}

const globalForGameHub = globalThis as unknown as {
  gameHub?: GameHub;
};

export const gameHub = globalForGameHub.gameHub ?? new GameHub();

if (process.env.NODE_ENV !== "production") {
  globalForGameHub.gameHub = gameHub;
}
