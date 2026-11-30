import type { AnyPersistentGameDefinition } from "./persistent-contract";
import { persistentFixture } from "./persistent-fixture/definition";

export class PersistentGameRegistry {
  private readonly definitions = new Map<
    string,
    AnyPersistentGameDefinition
  >();

  register(definition: AnyPersistentGameDefinition): void {
    const id = definition.meta.id;
    if (this.definitions.has(id)) {
      throw new Error(`Persistent game "${id}" is already registered`);
    }
    this.definitions.set(id, definition);
  }

  get(gameType: string): AnyPersistentGameDefinition {
    const definition = this.definitions.get(gameType);
    if (!definition) {
      throw new Error(`Unknown persistent game type "${gameType}"`);
    }
    return definition;
  }

  has(gameType: string): boolean {
    return this.definitions.has(gameType);
  }

  list(): readonly AnyPersistentGameDefinition[] {
    return [...this.definitions.values()];
  }
}

export const persistentGameRegistry = new PersistentGameRegistry();

export function registerPersistentGame(
  definition: AnyPersistentGameDefinition,
): void {
  persistentGameRegistry.register(definition);
}

export function getPersistentGameDefinition(
  gameType: string,
): AnyPersistentGameDefinition {
  return persistentGameRegistry.get(gameType);
}

export function listPersistentGameDefinitions(): readonly AnyPersistentGameDefinition[] {
  return persistentGameRegistry.list();
}

if (
  process.env["ENABLE_PERSISTENT_FIXTURE"] === "true" &&
  !persistentGameRegistry.has(persistentFixture.meta.id)
) {
  registerPersistentGame(persistentFixture);
}
