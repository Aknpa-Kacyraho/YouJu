import type { GameEntry } from "@/content/games";
import type { MusicEntry } from "@/content/music";

function hasMedia(value: string | null | undefined, id: string): boolean {
  return Boolean(value?.includes(`/media/${id}`));
}

export function findMediaReferences(
  id: string,
  games: GameEntry[],
  music: MusicEntry[],
): string[] {
  const references: string[] = [];

  for (const game of games) {
    if (hasMedia(game.cover, id)) {
      references.push(`游戏「${game.title}」封面`);
    }
    if (hasMedia(game.hero, id)) {
      references.push(`游戏「${game.title}」Hero`);
    }
    game.screenshots.forEach((screenshot, index) => {
      if (hasMedia(screenshot, id)) {
        references.push(`游戏「${game.title}」截图 ${index + 1}`);
      }
    });
  }

  for (const entry of music) {
    if (hasMedia(entry.cover, id)) {
      references.push(`音乐「${entry.title}」封面`);
    }
  }

  return references;
}
