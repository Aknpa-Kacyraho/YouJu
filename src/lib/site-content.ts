import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  gameEntries,
  type GameEntry,
  type GameRatings,
} from "@/content/games";
import {
  journalCategories,
  journalEntries,
  type JournalEntry,
  type JournalCategory,
} from "@/content/journal";
import { musicEntries, type MusicEntry } from "@/content/music";

const dataDir =
  process.env["STUDIO_DATA_DIR"] ??
  path.join(process.cwd(), "data", "studio");
const gamesFile = path.join(dataDir, "games.json");
const postsFile = path.join(dataDir, "posts.json");
const musicFile = path.join(dataDir, "music.json");
const mediaFile = path.join(dataDir, "media.json");
export const studioMediaDir =
  process.env["STUDIO_MEDIA_DIR"] ??
  path.join(process.cwd(), "data", "media");
const categoryIds = journalCategories.map((category) => category.id) as [
  JournalCategory,
  ...JournalCategory[],
];

const ratingSchema = z.object({
  visual: z.number().min(0).max(10).nullable(),
  story: z.number().min(0).max(10).nullable(),
  music: z.number().min(0).max(10).nullable(),
  character: z.number().min(0).max(10).nullable(),
  voice: z.number().min(0).max(10).nullable(),
  system: z.number().min(0).max(10).nullable(),
  branch: z.number().min(0).max(10).nullable(),
  replay: z.number().min(0).max(10).nullable(),
});

const gameSchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().min(1).max(120),
  originalTitle: z.string().max(160),
  platform: z.string().max(80),
  year: z.string().max(40),
  developer: z.string().max(120),
  cover: z.string().max(500),
  hero: z.string().max(500),
  screenshots: z.array(z.string().max(500)).max(8),
  review: z.string().max(1200),
  ratings: ratingSchema,
  externalUrl: z.string().max(500),
  sourceNote: z.string().max(500),
});

const postSchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().min(1).max(160),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.enum(categoryIds),
  summary: z.string().max(300),
  body: z.array(z.string().max(5000)).min(1).max(200),
});

const coverSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine(
    (value) =>
      value.startsWith("/hub/music/") ||
      value.startsWith("/media/") ||
      /^https:\/\//.test(value),
    { message: "封面必须是 /hub/music/、/media/ 或 https:// URL" },
  );

const appleMusicUrlSchema = z
  .string()
  .min(1)
  .max(2048)
  .refine((value) => value.startsWith("https://music.apple.com/"), {
    message: "链接必须是 https://music.apple.com/",
  });

const musicSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().min(1).max(200),
  artist: z.string().min(1).max(200),
  album: z.string().max(200),
  type: z.enum(["track", "album"]),
  cover: coverSchema.nullable(),
  externalUrl: appleMusicUrlSchema.nullable(),
  moment: z.boolean(),
  sortOrder: z.number().int().safe(),
});

const musicStoreSchema = z.object({
  version: z.literal(1),
  entries: z.array(musicSchema),
});

const mediaItemSchema = z.object({
  id: z.string().uuid(),
  ext: z.enum(["jpg", "png", "webp"]),
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
  size: z.number().int().positive().max(5 * 1024 * 1024),
  width: z.number().int().min(1).max(10_000),
  height: z.number().int().min(1).max(10_000),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  createdAt: z.string().min(1).max(40),
});

const mediaStoreSchema = z.object({
  version: z.literal(1),
  items: z.array(mediaItemSchema),
});

const gamesSchema = z.array(gameSchema);
const postsSchema = z.array(postSchema);

export type MediaItem = z.infer<typeof mediaItemSchema>;

export const studioContentSchemas = {
  games: gamesSchema,
  posts: postsSchema,
  music: musicStoreSchema,
  media: mediaStoreSchema,
} as const;

function seedGames(): GameEntry[] {
  return gameEntries.map((game) => ({
    ...game,
    screenshots: [...game.screenshots],
    ratings: { ...game.ratings },
  }));
}

async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function writeJsonFile(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await fs.rename(temp, file);
}

export async function readGames(): Promise<GameEntry[]> {
  const raw = await readJsonFile<unknown>(gamesFile);
  if (raw === null) return seedGames();
  return gamesSchema.parse(raw) as GameEntry[];
}

export async function getGame(slug: string): Promise<GameEntry | undefined> {
  const games = await readGames();
  return games.find((game) => game.slug === slug);
}

export async function writeGames(games: GameEntry[]): Promise<void> {
  const parsed = gamesSchema.parse(games);
  await writeJsonFile(gamesFile, parsed);
}

function seedPosts(): JournalEntry[] {
  return journalEntries.map((post) => ({ ...post, body: [...post.body] }));
}

export async function readPosts(): Promise<JournalEntry[]> {
  const raw = await readJsonFile<unknown>(postsFile);
  if (raw === null) return seedPosts();
  return postsSchema.parse(raw) as JournalEntry[];
}

export async function getPost(slug: string): Promise<JournalEntry | undefined> {
  const posts = await readPosts();
  return posts.find((post) => post.slug === slug);
}

export async function writePosts(posts: JournalEntry[]): Promise<void> {
  const parsed = postsSchema.parse(posts);
  await writeJsonFile(postsFile, parsed);
}

export type MusicStoreStatus = "ok" | "missing" | "invalid";

export interface MusicStoreResult {
  entries: MusicEntry[];
  status: MusicStoreStatus;
  error?: string;
}

function seedMusic(): MusicEntry[] {
  return musicEntries
    .map((entry) => ({ ...entry }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function readMusicStore(): Promise<MusicStoreResult> {
  let raw: unknown;
  try {
    raw = await readJsonFile<unknown>(musicFile);
  } catch (error) {
    return {
      entries: seedMusic(),
      status: "invalid",
      error: error instanceof Error ? error.message : String(error),
    };
  }

  if (raw === null) {
    return { entries: seedMusic(), status: "missing" };
  }

  const parsed = musicStoreSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      entries: seedMusic(),
      status: "invalid",
      error: parsed.error.message,
    };
  }

  return {
    entries: [...parsed.data.entries].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    ),
    status: "ok",
  };
}

export async function readMusic(): Promise<MusicEntry[]> {
  return (await readMusicStore()).entries;
}

export async function writeMusic(entries: MusicEntry[]): Promise<void> {
  const parsed = musicSchema.array().parse(entries);
  try {
    await fs.copyFile(musicFile, `${musicFile}.bak`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  await writeJsonFile(musicFile, { version: 1, entries: parsed });
}

export type MediaStoreStatus = "ok" | "missing" | "invalid";

export interface MediaStoreResult {
  items: MediaItem[];
  status: MediaStoreStatus;
  error?: string;
}

export async function readMediaStore(): Promise<MediaStoreResult> {
  let raw: unknown;
  try {
    raw = await readJsonFile<unknown>(mediaFile);
  } catch (error) {
    return {
      items: [],
      status: "invalid",
      error: error instanceof Error ? error.message : String(error),
    };
  }

  if (raw === null) {
    return { items: [], status: "missing" };
  }

  const parsed = mediaStoreSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      items: [],
      status: "invalid",
      error: parsed.error.message,
    };
  }

  return { items: parsed.data.items, status: "ok" };
}

export async function writeMedia(items: MediaItem[]): Promise<void> {
  const parsed = mediaStoreSchema.parse({ version: 1, items });
  try {
    await fs.copyFile(mediaFile, `${mediaFile}.bak`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  await writeJsonFile(mediaFile, parsed);
}

export interface StudioAuditEvent {
  action: string;
  actorId: string;
  entity: "game" | "post" | "music" | "media";
  slug: string;
}

export async function appendStudioAudit(
  event: StudioAuditEvent,
): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.appendFile(
    path.join(dataDir, "audit.log"),
    `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`,
    "utf8",
  );
}

export function emptyRatings(): GameRatings {
  return {
    visual: null,
    story: null,
    music: null,
    character: null,
    voice: null,
    system: null,
    branch: null,
    replay: null,
  };
}
