import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gameEntries } from "@/content/games";
import { musicEntries } from "@/content/music";
import {
  pruneStudioSnapshots,
  runStudioBackup,
  runStudioRestore,
  validateStudioFile,
  validateStudioSnapshot,
} from "@/lib/studio-backup";

let root: string;
let sourceDir: string;
let backupDir: string;

async function writeSource(overrides: Record<string, unknown> = {}) {
  await mkdir(sourceDir, { recursive: true });
  const files: Record<string, unknown> = {
    "games.json": gameEntries,
    "posts.json": [],
    "music.json": { version: 1, entries: musicEntries },
    ...overrides,
  };
  for (const [name, value] of Object.entries(files)) {
    await writeFile(
      path.join(sourceDir, name),
      `${JSON.stringify(value, null, 2)}\n`,
      "utf8",
    );
  }
}

function envForTest(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    STUDIO_BACKUP_REQUIRE_AGE: "false",
    BACKUP_AGE_RECIPIENT: "",
    BACKUP_OFFSITE_DIR: "",
    BACKUP_ALERT_WEBHOOK: "",
  };
}

async function createSnapshot() {
  return runStudioBackup({
    sourceDir,
    backupDir,
    env: envForTest(),
    encrypt: false,
    now: new Date("2026-11-29T12:00:00.000Z"),
  });
}

describe("studio backup and restore", () => {
  beforeEach(async () => {
    const tmpRoot = path.join(process.cwd(), ".tmp");
    await mkdir(tmpRoot, { recursive: true });
    root = await mkdtemp(path.join(tmpRoot, "studio-backup-test-"));
    sourceDir = path.join(root, "data", "studio");
    backupDir = path.join(root, "backups", "studio");
    await writeSource();
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("creates a snapshot with a manifest and restores it", async () => {
    const snapshot = await createSnapshot();
    expect(snapshot.encrypted).toBe(false);
    expect(snapshot.archive.endsWith(".tar.gz")).toBe(true);
    expect(snapshot.manifest.files.map((file) => file.name).sort()).toEqual([
      "games.json",
      "music.json",
      "posts.json",
    ]);

    const music = snapshot.manifest.files.find(
      (file) => file.name === "music.json",
    );
    expect(music?.records).toBe(musicEntries.length);
    expect(music?.version).toBe(1);

    const sidecar = await readFile(`${snapshot.archive}.sha256`, "utf8");
    expect(sidecar).toContain(snapshot.sha256);

    const targetDir = path.join(root, "restore-target");
    const restored = await runStudioRestore({
      backupPath: snapshot.archive,
      targetDir,
      env: envForTest(),
      workDir: path.join(root, "restore-work-"),
    });

    expect(restored.validation.games).toBe(gameEntries.length);
    expect(restored.validation.posts).toBe(0);
    expect(restored.validation.music).toBe(musicEntries.length);
    expect(restored.previous).toBeNull();

    const restoredMusic = JSON.parse(
      await readFile(path.join(targetDir, "music.json"), "utf8"),
    ) as { version: number; entries: unknown[] };
    expect(restoredMusic.version).toBe(1);
    expect(restoredMusic.entries).toHaveLength(musicEntries.length);
  });

  it("backs up and restores media binaries with the studio index", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const bytes = Buffer.from(
      "not-a-real-image-but-a-stable-binary-for-hash-testing",
      "utf8",
    );
    const mediaSource = path.join(root, "data", "media");
    await mkdir(mediaSource, { recursive: true });
    await writeFile(path.join(mediaSource, `${id}.webp`), bytes);
    await writeFile(
      path.join(sourceDir, "media.json"),
      JSON.stringify({
        version: 1,
        items: [
          {
            id,
            ext: "webp",
            mime: "image/webp",
            size: bytes.length,
            width: 64,
            height: 64,
            sha256: createHash("sha256").update(bytes).digest("hex"),
            createdAt: "2026-11-29T12:00:00.000Z",
          },
        ],
      }),
      "utf8",
    );

    const snapshot = await createSnapshot();
    try {
      expect(
        snapshot.manifest.files.some((file) => file.name === `media/${id}.webp`),
      ).toBe(true);
      expect(snapshot.manifest.mediaSourceDir).toBe(mediaSource);

      const targetDir = path.join(root, "restore-with-media");
      const mediaTarget = path.join(root, "restore-media");
      const restored = await runStudioRestore({
        backupPath: snapshot.archive,
        targetDir,
        mediaTargetDir: mediaTarget,
        env: envForTest(),
        workDir: path.join(root, "restore-work-"),
      });

      expect(restored.mediaTarget).toBe(mediaTarget);
      expect(await readFile(path.join(mediaTarget, `${id}.webp`))).toEqual(
        bytes,
      );
      expect(restored.validation.media).toBe(1);
      expect(
        JSON.parse(await readFile(path.join(targetDir, "media.json"), "utf8")),
      ).toHaveProperty("version", 1);
    } finally {
      await rm(mediaSource, { recursive: true, force: true });
    }
  });

  it("refuses a non-empty target and preserves it on forced restore", async () => {
    const snapshot = await createSnapshot();
    const targetDir = path.join(root, "existing");
    await mkdir(targetDir, { recursive: true });
    await writeFile(path.join(targetDir, "keep.txt"), "keep", "utf8");

    await expect(
      runStudioRestore({
        backupPath: snapshot.archive,
        targetDir,
        env: envForTest(),
        workDir: path.join(root, "restore-work-"),
      }),
    ).rejects.toThrow(/not empty/);

    const forced = await runStudioRestore({
      backupPath: snapshot.archive,
      targetDir,
      force: true,
      env: envForTest(),
      workDir: path.join(root, "restore-work-"),
    });
    expect(forced.previous).toBeTruthy();
    expect(
      await readFile(path.join(forced.previous!, "keep.txt"), "utf8"),
    ).toBe("keep");
    expect(
      JSON.parse(await readFile(path.join(targetDir, "music.json"), "utf8")),
    ).toHaveProperty("version", 1);
  });

  it("rejects a tampered snapshot before writing the target", async () => {
    const snapshot = await createSnapshot();
    const extractDir = path.join(root, "extract");
    await mkdir(extractDir, { recursive: true });
    execFileSync("tar", ["-xzf", snapshot.archive, "-C", extractDir]);

    const musicFile = path.join(extractDir, "music.json");
    const raw = await readFile(musicFile, "utf8");
    const tampered = raw.replace("過惰幻", "過惰偽");
    expect(tampered).not.toBe(raw);
    expect(Buffer.byteLength(tampered)).toBe(Buffer.byteLength(raw));
    await writeFile(musicFile, tampered, "utf8");

    await expect(validateStudioSnapshot(extractDir)).rejects.toThrow(
      /hash mismatch/,
    );

    const tamperedArchive = path.join(root, "tampered.tar.gz");
    execFileSync("tar", ["-czf", tamperedArchive, "-C", extractDir, "."]);

    const targetDir = path.join(root, "tampered-target");
    await expect(
      runStudioRestore({
        backupPath: tamperedArchive,
        targetDir,
        env: envForTest(),
        workDir: path.join(root, "restore-work-"),
      }),
    ).rejects.toThrow(/size mismatch|hash mismatch/);
    await expect(
      readFile(path.join(targetDir, "music.json"), "utf8"),
    ).rejects.toThrow();
  });

  it("does not create a snapshot from invalid primary content", async () => {
    await writeSource({
      "music.json": { version: 2, entries: musicEntries },
    });

    await expect(createSnapshot()).rejects.toThrow(/schema validation/);
    const daily = path.join(backupDir, "daily");
    await expect(readFile(path.join(daily, "missing"), "utf8")).rejects.toThrow();
  });

  it("keeps an invalid legacy .bak without failing the primary backup", async () => {
    await writeFile(
      path.join(sourceDir, "music.json.bak"),
      "{ broken",
      "utf8",
    );
    const snapshot = await createSnapshot();
    const legacy = snapshot.manifest.files.find(
      (file) => file.name === "music.json.bak",
    );
    expect(legacy).toMatchObject({ valid: false });
    expect(snapshot.manifest.files.some((file) => file.name === "music.json")).toBe(
      true,
    );
  });

  it("keeps only the configured number of snapshots and sidecars", async () => {
    const dir = path.join(root, "retention");
    await mkdir(dir, { recursive: true });
    for (let index = 0; index < 5; index += 1) {
      const name = `studio-2026112${index}T000000000Z-test.tar.gz`;
      await writeFile(path.join(dir, name), "archive", "utf8");
      await writeFile(path.join(dir, `${name}.sha256`), "hash", "utf8");
      await writeFile(path.join(dir, `${name}.meta.json`), "{}", "utf8");
    }

    expect(await pruneStudioSnapshots(dir, 3)).toBe(2);
    const remaining = (await readdir(dir)).filter((name) =>
      name.endsWith(".tar.gz"),
    );
    expect(remaining).toHaveLength(3);
    expect(remaining.sort()).toEqual([
      "studio-20261122T000000000Z-test.tar.gz",
      "studio-20261123T000000000Z-test.tar.gz",
      "studio-20261124T000000000Z-test.tar.gz",
    ]);
  });

  it("validates individual files and versions", () => {
    expect(
      validateStudioFile("music.json", { version: 1, entries: musicEntries }),
    ).toMatchObject({ valid: true, version: 1, records: musicEntries.length });
    expect(
      validateStudioFile("music.json", { version: 2, entries: [] }),
    ).toMatchObject({ valid: false });
    expect(validateStudioFile("games.json", gameEntries)).toMatchObject({
      valid: true,
      records: gameEntries.length,
    });
    expect(validateStudioFile("unknown.json", {})).toMatchObject({
      valid: false,
    });
  });
});
