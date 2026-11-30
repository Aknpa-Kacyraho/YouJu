import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicEntry } from "@/content/music";

const mocks = vi.hoisted(() => ({
  requireStudioAdmin: vi.fn(),
  assertStudioWriteRate: vi.fn(),
  readMusicStore: vi.fn(),
  writeMusic: vi.fn(),
  appendStudioAudit: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));
vi.mock("@/platform/auth/studio-guards", () => ({
  requireStudioAdmin: mocks.requireStudioAdmin,
}));
vi.mock("@/lib/studio-rate-limit", () => ({
  assertStudioWriteRate: mocks.assertStudioWriteRate,
}));
vi.mock("@/lib/site-content", () => ({
  readMusicStore: mocks.readMusicStore,
  writeMusic: mocks.writeMusic,
  appendStudioAudit: mocks.appendStudioAudit,
  readGames: vi.fn(),
  readPosts: vi.fn(),
  writeGames: vi.fn(),
  writePosts: vi.fn(),
}));

import { deleteMusicAction } from "@/app/studio/actions";

const entry: MusicEntry = {
  id: "music-test",
  title: "测试曲目",
  artist: "测试",
  album: "",
  type: "track",
  cover: null,
  externalUrl: null,
  moment: false,
  sortOrder: 10,
};

function form(confirm: string | null, id = entry.id): FormData {
  const data = new FormData();
  data.set("id", id);
  if (confirm !== null) data.set("confirm", confirm);
  return data;
}

describe("deleteMusicAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireStudioAdmin.mockResolvedValue({ user: { id: "actor" } });
    mocks.readMusicStore.mockResolvedValue({
      status: "ok",
      entries: [entry],
    });
    mocks.writeMusic.mockResolvedValue(undefined);
    mocks.appendStudioAudit.mockResolvedValue(undefined);
    mocks.redirect.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT");
    });
  });

  it("rejects without confirmation before writing and audits the attempt", async () => {
    const state = await deleteMusicAction(null, form(null));

    expect(state).toMatchObject({
      status: "error",
      code: "CONFIRMATION_REQUIRED",
    });
    expect(mocks.writeMusic).not.toHaveBeenCalled();
    expect(mocks.appendStudioAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "music.delete.rejected",
        entity: "music",
        slug: entry.id,
      }),
    );
  });

  it("deletes only when confirmation is present", async () => {
    await expect(
      deleteMusicAction(null, form("yes")),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.writeMusic).toHaveBeenCalledWith([]);
    expect(mocks.appendStudioAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "music.delete",
        slug: entry.id,
      }),
    );
  });

  it("returns a store error instead of throwing on corrupt music.json", async () => {
    mocks.readMusicStore.mockResolvedValue({
      status: "invalid",
      entries: [entry],
    });

    const state = await deleteMusicAction(null, form("yes"));
    expect(state).toMatchObject({ status: "error", code: "STORE_ERROR" });
    expect(mocks.writeMusic).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND for an unknown id", async () => {
    const state = await deleteMusicAction(null, form("yes", "missing"));
    expect(state).toMatchObject({ status: "error", code: "NOT_FOUND" });
    expect(mocks.writeMusic).not.toHaveBeenCalled();
  });
});
