import "dotenv/config";
import {
  readGames,
  readMediaStore,
  readMusicStore,
  readPosts,
} from "../src/lib/site-content";

async function main(): Promise<void> {
  const games = await readGames();
  const posts = await readPosts();
  const music = await readMusicStore();
  const media = await readMediaStore();
  console.log(
    JSON.stringify({
      games: games.length,
      posts: posts.length,
      music: music.entries.length,
      media: media.items.length,
      musicStatus: music.status,
      mediaStatus: media.status,
    }),
  );
}

main().catch((error: unknown) => {
  console.error(
    JSON.stringify({
      event: "studio_validate_failed",
      reason: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});
