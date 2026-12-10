import type { AnyGameDefinition } from "./contract";
import { artillery } from "./artillery/definition";
import { ataxx } from "./ataxx/definition";
import { auction } from "./auction/definition";
import { catMouse } from "./cat-mouse/definition";
import { connectFour } from "./connect-four/definition";
import { coopStation } from "./coop-station/definition";
import { demoQuick } from "./demo-quick/definition";
import { engineFixture } from "./fixture/definition";
import { hinotiTavern } from "./hinoti-tavern/definition";
import { reversi } from "./reversi/definition";
import { reverseTavern } from "./reverse-tavern/definition";
import { sync } from "./sync/definition";

export class GameRegistry {
  private readonly definitions = new Map<string, AnyGameDefinition>();

  register(definition: AnyGameDefinition): void {
    const id = definition.meta.id;
    if (this.definitions.has(id)) {
      throw new Error(`Game "${id}" is already registered`);
    }
    this.definitions.set(id, definition);
  }

  get(gameType: string): AnyGameDefinition {
    const definition = this.definitions.get(gameType);
    if (!definition) {
      throw new Error(`Unknown game type "${gameType}"`);
    }
    return definition;
  }

  has(gameType: string): boolean {
    return this.definitions.has(gameType);
  }

  list(): readonly AnyGameDefinition[] {
    return [...this.definitions.values()];
  }
}

/**
 * P2-A 先建立空注册表；P2-B 的示例游戏通过 register 注册。
 * 不要在平台层按 gameType 写 if/else。
 */
export const gameRegistry = new GameRegistry();

export function registerGame(definition: AnyGameDefinition): void {
  gameRegistry.register(definition);
}

export function getGameDefinition(gameType: string): AnyGameDefinition {
  return gameRegistry.get(gameType);
}

export function listGameDefinitions(): readonly AnyGameDefinition[] {
  return gameRegistry.list();
}

registerGame(demoQuick);
registerGame(connectFour);
registerGame(reversi);
registerGame(ataxx);
registerGame(artillery);
registerGame(reverseTavern);
registerGame(hinotiTavern);
registerGame(coopStation);
registerGame(catMouse);
registerGame(sync);
registerGame(auction);

if (
  process.env["ENABLE_ENGINE_FIXTURE"] === "true" &&
  !gameRegistry.has(engineFixture.meta.id)
) {
  registerGame(engineFixture);
}
