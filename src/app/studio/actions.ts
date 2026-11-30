"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  gameRatingKeys,
  type GameEntry,
  type GameRatings,
} from "@/content/games";
import type { JournalCategory, JournalEntry } from "@/content/journal";
import type { MusicEntry } from "@/content/music";
import {
  appendStudioAudit,
  readGames,
  readMusicStore,
  readPosts,
  writeGames,
  writeMusic,
  writePosts,
} from "@/lib/site-content";
import { assertStudioWriteRate } from "@/lib/studio-rate-limit";
import { requireStudioAdmin } from "@/platform/auth/studio-guards";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function rating(formData: FormData, key: string): number | null {
  const raw = text(formData, key);
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.max(0, Math.min(10, value)) : null;
}

function screenshots(formData: FormData): string[] {
  return text(formData, "screenshots")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function gameFromForm(formData: FormData): GameEntry {
  const ratings = {} as GameRatings;
  for (const { key } of gameRatingKeys) {
    ratings[key] = rating(formData, `rating-${key}`);
  }

  return {
    slug: text(formData, "slug").toLowerCase(),
    title: text(formData, "title"),
    originalTitle: text(formData, "originalTitle"),
    platform: text(formData, "platform"),
    year: text(formData, "year"),
    developer: text(formData, "developer"),
    cover: text(formData, "cover"),
    hero: text(formData, "hero"),
    screenshots: screenshots(formData),
    review: text(formData, "review"),
    ratings,
    externalUrl: text(formData, "externalUrl"),
    sourceNote: text(formData, "sourceNote"),
  };
}

export async function saveGameAction(formData: FormData): Promise<void> {
  const current = await requireStudioAdmin(await headers());
  assertStudioWriteRate(current.user.id);

  const originalSlug = text(formData, "originalSlug");
  const game = gameFromForm(formData);
  const games = await readGames();
  const index = games.findIndex((entry) => entry.slug === originalSlug);

  if (
    games.some(
      (entry, entryIndex) =>
        entry.slug === game.slug && entryIndex !== index,
    )
  ) {
    throw new Error("Slug 已存在，请换一个");
  }

  if (index >= 0) {
    games[index] = game;
  } else {
    games.unshift(game);
  }

  await writeGames(games);
  await appendStudioAudit({
    action: "game.save",
    actorId: current.user.id,
    entity: "game",
    slug: game.slug,
  });
  revalidatePath("/games");
  revalidatePath("/studio/games");
  revalidatePath(`/games/${game.slug}`);
  if (originalSlug && originalSlug !== game.slug) {
    revalidatePath(`/games/${originalSlug}`);
  }
  redirect("/studio/games");
}

export async function deleteGameAction(formData: FormData): Promise<void> {
  const current = await requireStudioAdmin(await headers());
  assertStudioWriteRate(current.user.id);
  if (text(formData, "confirm") !== "yes") {
    throw new Error("请先勾选确认删除");
  }

  const slug = text(formData, "slug");
  const games = (await readGames()).filter((entry) => entry.slug !== slug);
  await writeGames(games);
  await appendStudioAudit({
    action: "game.delete",
    actorId: current.user.id,
    entity: "game",
    slug,
  });
  revalidatePath("/games");
  revalidatePath(`/games/${slug}`);
  revalidatePath("/studio/games");
  redirect("/studio/games");
}

export async function savePostAction(formData: FormData): Promise<void> {
  const current = await requireStudioAdmin(await headers());
  assertStudioWriteRate(current.user.id);

  const originalSlug = text(formData, "originalSlug");
  const slug = text(formData, "slug").toLowerCase();
  const posts = await readPosts();
  const index = posts.findIndex((entry) => entry.slug === originalSlug);

  if (
    posts.some(
      (entry, entryIndex) =>
        entry.slug === slug && entryIndex !== index,
    )
  ) {
    throw new Error("Slug 已存在，请换一个");
  }

  const post: JournalEntry = {
    slug,
    title: text(formData, "title"),
    date: text(formData, "date"),
    category: text(formData, "category") as JournalCategory,
    summary: text(formData, "summary"),
    body: text(formData, "body")
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean),
  };

  if (index >= 0) {
    posts[index] = post;
  } else {
    posts.unshift(post);
  }

  await writePosts(posts);
  await appendStudioAudit({
    action: "post.save",
    actorId: current.user.id,
    entity: "post",
    slug: post.slug,
  });
  revalidatePath("/journal");
  revalidatePath("/studio/posts");
  revalidatePath(`/journal/${post.slug}`);
  if (originalSlug && originalSlug !== post.slug) {
    revalidatePath(`/journal/${originalSlug}`);
  }
  redirect("/studio/posts");
}

export async function deletePostAction(formData: FormData): Promise<void> {
  const current = await requireStudioAdmin(await headers());
  assertStudioWriteRate(current.user.id);
  if (text(formData, "confirm") !== "yes") {
    throw new Error("请先勾选确认删除");
  }

  const slug = text(formData, "slug");
  const posts = (await readPosts()).filter((entry) => entry.slug !== slug);
  await writePosts(posts);
  await appendStudioAudit({
    action: "post.delete",
    actorId: current.user.id,
    entity: "post",
    slug,
  });
  revalidatePath("/journal");
  revalidatePath(`/journal/${slug}`);
  revalidatePath("/studio/posts");
  redirect("/studio/posts");
}

export async function saveMusicAction(formData: FormData): Promise<void> {
  const current = await requireStudioAdmin(await headers());
  assertStudioWriteRate(current.user.id);

  const store = await readMusicStore();
  if (store.status === "invalid") {
    throw new Error("music.json 已损坏，请先修复后再保存");
  }

  const originalId = text(formData, "originalId");
  const entries = store.entries;
  const index = entries.findIndex((entry) => entry.id === originalId);
  const id =
    originalId ||
    `music-${randomUUID().slice(0, 8)}`;
  const nextSortOrder =
    index >= 0
      ? (entries[index]?.sortOrder ?? 0)
      : entries.reduce(
          (max, entry) => Math.max(max, entry.sortOrder),
          0,
        ) + 10;

  const entry: MusicEntry = {
    id,
    title: text(formData, "title"),
    artist: text(formData, "artist"),
    album: text(formData, "album"),
    type: text(formData, "type") as MusicEntry["type"],
    cover: text(formData, "cover") || null,
    externalUrl: text(formData, "externalUrl") || null,
    moment: text(formData, "moment") === "yes",
    sortOrder: nextSortOrder,
  };

  if (index >= 0) {
    entries[index] = entry;
  } else {
    entries.push(entry);
  }

  await writeMusic(entries);
  await appendStudioAudit({
    action: "music.save",
    actorId: current.user.id,
    entity: "music",
    slug: id,
  });
  revalidatePath("/music");
  revalidatePath("/studio/music");
  redirect("/studio/music");
}

export type MusicDeleteState =
  | {
      status: "error";
      code: "CONFIRMATION_REQUIRED" | "NOT_FOUND" | "STORE_ERROR";
      message: string;
    }
  | null;

export async function deleteMusicAction(
  _previous: MusicDeleteState,
  formData: FormData,
): Promise<MusicDeleteState> {
  const current = await requireStudioAdmin(await headers());
  assertStudioWriteRate(current.user.id);
  const id = text(formData, "id");

  if (text(formData, "confirm") !== "yes") {
    await appendStudioAudit({
      action: "music.delete.rejected",
      actorId: current.user.id,
      entity: "music",
      slug: id,
    }).catch(() => undefined);
    return {
      status: "error",
      code: "CONFIRMATION_REQUIRED",
      message: "请先勾选删除确认，再执行删除。",
    };
  }

  const store = await readMusicStore();
  if (store.status === "invalid") {
    return {
      status: "error",
      code: "STORE_ERROR",
      message: "music.json 已损坏，请先修复后再操作。",
    };
  }

  const index = store.entries.findIndex((entry) => entry.id === id);
  if (!id || index < 0) {
    return {
      status: "error",
      code: "NOT_FOUND",
      message: "这条音乐已经不存在，请刷新列表后重试。",
    };
  }

  const entries = store.entries
    .filter((entry) => entry.id !== id)
    .map((entry, order) => ({
      ...entry,
      sortOrder: (order + 1) * 10,
    }));

  await writeMusic(entries);
  await appendStudioAudit({
    action: "music.delete",
    actorId: current.user.id,
    entity: "music",
    slug: id,
  });
  revalidatePath("/music");
  revalidatePath("/studio/music");
  redirect("/studio/music");
}

export async function moveMusicAction(formData: FormData): Promise<void> {
  const current = await requireStudioAdmin(await headers());
  assertStudioWriteRate(current.user.id);

  const store = await readMusicStore();
  if (store.status === "invalid") {
    throw new Error("music.json 已损坏，请先修复后再操作");
  }

  const id = text(formData, "id");
  const direction = text(formData, "direction");
  const entries = [...store.entries];
  const index = entries.findIndex((entry) => entry.id === id);
  const target = index + (direction === "up" ? -1 : 1);

  if (index >= 0 && target >= 0 && target < entries.length) {
    const currentEntry = entries[index];
    const targetEntry = entries[target];
    if (!currentEntry || !targetEntry) {
      redirect("/studio/music");
    }
    entries[index] = targetEntry;
    entries[target] = currentEntry;
    const normalized = entries.map((entry, order) => ({
      ...entry,
      sortOrder: (order + 1) * 10,
    }));
    await writeMusic(normalized);
    await appendStudioAudit({
      action: "music.move",
      actorId: current.user.id,
      entity: "music",
      slug: id,
    });
    revalidatePath("/music");
    revalidatePath("/studio/music");
  }

  redirect("/studio/music");
}
