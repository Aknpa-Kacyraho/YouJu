import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ZodTypeAny } from "zod";
import { studioContentSchemas } from "./site-content";

const CONTENT_FILES = [
  "games.json",
  "posts.json",
  "music.json",
  "media.json",
] as const;
const CONTENT_FILE_SET = new Set<string>(CONTENT_FILES);
const SNAPSHOT_RE = /^studio-.*\.tar\.gz(?:\.age)?$/;
const MEDIA_FILE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i;
const MEDIA_PATH_RE = /^media\/[0-9a-f-]{36}\.(jpg|png|webp)$/i;
const MANIFEST_FORMAT = "youju-studio-backup";
const MANIFEST_VERSION = 1;

type ContentKind = "games" | "posts" | "music" | "media";

interface ManifestFile {
  name: string;
  bytes: number;
  sha256: string;
  valid: boolean;
  version: number | null;
  records: number | null;
  error?: string;
}

export interface StudioBackupManifest {
  format: typeof MANIFEST_FORMAT;
  version: typeof MANIFEST_VERSION;
  createdAt: string;
  sourceDir: string;
  mediaSourceDir?: string | null;
  appImage: string | null;
  consistency: { attempts: number; stable: true };
  files: ManifestFile[];
}

export interface StudioBackupResult {
  archive: string;
  sha256: string;
  bytes: number;
  manifest: StudioBackupManifest;
  weekly: string | null;
  offsite: string | null;
  pruned: { daily: number; weekly: number };
  encrypted: boolean;
}

export interface StudioRestoreResult {
  target: string;
  mediaTarget: string | null;
  previous: string | null;
  previousMedia: string | null;
  manifest: StudioBackupManifest;
  validation: { games: number; posts: number; music: number; media: number };
}

export function studioBackupTimestamp(date = new Date()): string {
  const iso = date.toISOString();
  return `${iso.slice(0, 10).replaceAll("-", "")}T${iso
    .slice(11, 23)
    .replaceAll(":", "")
    .replace(".", "")}Z`;
}

export function studioBackupDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve(
    env["STUDIO_BACKUP_DIR"] ??
      path.join(env["BACKUP_DIR"] ?? "backups", "studio"),
  );
}

function log(event: string, extra: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...extra }));
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  hash.update(await readFile(file));
  return hash.digest("hex");
}

function runCommand(
  command: string,
  args: string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    timeoutMs?: number;
  } = {},
): string {
  const useShell =
    process.platform === "win32" && /\.(cmd|bat)$/i.test(command);
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? process.cwd(),
    env: options.env ?? process.env,
    encoding: "utf8",
    timeout: options.timeoutMs ?? 120_000,
    maxBuffer: 10 * 1024 * 1024,
    shell: useShell,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(command)} failed (${result.status}): ${
        result.stderr || result.stdout || "unknown error"
      }`,
    );
  }
  return result.stdout;
}

async function sendAlert(
  payload: Record<string, unknown>,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const webhook = env["BACKUP_ALERT_WEBHOOK"];
  if (!webhook) return;
  try {
    await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ at: new Date().toISOString(), ...payload }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch (error) {
    log("alert_failed", {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}

function readRecipients(env: NodeJS.ProcessEnv): string[] {
  return (env["BACKUP_AGE_RECIPIENT"] ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function ageBin(env: NodeJS.ProcessEnv): string {
  return env["BACKUP_AGE_BIN"] ?? "age";
}

function checkAge(bin: string): void {
  runCommand(bin, ["--version"]);
}

async function encryptAge(
  input: string,
  output: string,
  recipients: string[],
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const bin = ageBin(env);
  checkAge(bin);
  await rm(output, { force: true });
  const args: string[] = [];
  for (const recipient of recipients) args.push("-r", recipient);
  args.push("-o", output, input);
  runCommand(bin, args);
  const header = (await readFile(output)).subarray(0, 21).toString("utf8");
  if (!header.startsWith("age-encryption.org/v1")) {
    throw new Error("encrypted studio backup does not have an age header");
  }
}

async function decryptAge(
  input: string,
  output: string,
  identity: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const bin = ageBin(env);
  checkAge(bin);
  await rm(output, { force: true });
  runCommand(bin, ["-d", "-i", identity, "-o", output, input]);
  if (!(await pathExists(output))) {
    throw new Error("age decryption produced no output");
  }
}

function contentKind(fileName: string): ContentKind | null {
  const base = fileName.endsWith(".bak")
    ? fileName.slice(0, -".bak".length)
    : fileName;
  return CONTENT_FILE_SET.has(base) ? (base.slice(0, -5) as ContentKind) : null;
}

function schemaFor(kind: ContentKind): ZodTypeAny {
  return studioContentSchemas[kind];
}

export function validateStudioFile(
  fileName: string,
  value: unknown,
): Omit<ManifestFile, "name" | "bytes" | "sha256"> {
  const kind = contentKind(fileName);
  if (!kind) {
    return {
      valid: false,
      version: null,
      records: null,
      error: "unknown studio file",
    };
  }

  const parsed = schemaFor(kind).safeParse(value);
  if (!parsed.success) {
    return {
      valid: false,
      version: null,
      records: null,
      error: parsed.error.message.slice(0, 500),
    };
  }

  if (kind === "music") {
    const data = parsed.data as { version: number; entries: unknown[] };
    return {
      valid: data.version === 1,
      version: data.version,
      records: data.entries.length,
      ...(data.version === 1 ? {} : { error: "unsupported music store version" }),
    };
  }

  if (kind === "media") {
    const data = parsed.data as { version: number; items: unknown[] };
    return {
      valid: data.version === 1,
      version: data.version,
      records: data.items.length,
      ...(data.version === 1 ? {} : { error: "unsupported media store version" }),
    };
  }

  const data = parsed.data as unknown[];
  return { valid: true, version: null, records: data.length };
}

async function snapshotFiles(
  sourceDir: string,
  stagingDir: string,
  attempts = 5,
): Promise<number> {
  const names = [
    ...CONTENT_FILES,
    ...CONTENT_FILES.map((name) => `${name}.bak`),
  ];

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    await rm(stagingDir, { recursive: true, force: true });
    await mkdir(stagingDir, { recursive: true });
    let stable = true;

    for (const name of names) {
      const source = path.join(sourceDir, name);
      const target = path.join(stagingDir, name);
      if (!(await pathExists(source))) continue;
      await copyFile(source, target);
      const [sourceHash, targetHash] = await Promise.all([
        sha256File(source),
        sha256File(target),
      ]);
      if (sourceHash !== targetHash) {
        stable = false;
        break;
      }
    }

    if (!stable) {
      await delay(40 * attempt);
      continue;
    }

    for (const name of names) {
      const source = path.join(sourceDir, name);
      const target = path.join(stagingDir, name);
      if (!(await pathExists(target))) continue;
      if (!(await pathExists(source))) {
        stable = false;
        break;
      }
      if ((await sha256File(source)) !== (await sha256File(target))) {
        stable = false;
        break;
      }
    }

    if (stable) return attempt;
    await delay(40 * attempt);
  }

  throw new Error(
    `studio content did not stabilize after ${attempts} attempts`,
  );
}

async function listMediaFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && MEDIA_FILE_RE.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function snapshotMedia(
  sourceDir: string,
  stagingDir: string,
  attempts = 5,
): Promise<string[]> {
  const names = await listMediaFiles(sourceDir);
  if (names.length === 0) return [];

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    await rm(stagingDir, { recursive: true, force: true });
    await mkdir(stagingDir, { recursive: true });
    let stable = true;
    for (const name of names) {
      const source = path.join(sourceDir, name);
      const target = path.join(stagingDir, name);
      await copyFile(source, target);
      if ((await sha256File(source)) !== (await sha256File(target))) {
        stable = false;
        break;
      }
    }
    if (stable) return names;
    await delay(40 * attempt);
  }
  throw new Error(`media content did not stabilize after ${attempts} attempts`);
}

export async function readStudioManifest(
  snapshotDir: string,
): Promise<StudioBackupManifest> {
  const raw = await readFile(path.join(snapshotDir, "manifest.json"), "utf8");
  const parsed = JSON.parse(raw) as Partial<StudioBackupManifest>;
  if (
    parsed.format !== MANIFEST_FORMAT ||
    parsed.version !== MANIFEST_VERSION ||
    !Array.isArray(parsed.files) ||
    typeof parsed.createdAt !== "string"
  ) {
    throw new Error("unsupported studio backup manifest");
  }
  return parsed as StudioBackupManifest;
}

export async function validateStudioSnapshot(
  snapshotDir: string,
): Promise<StudioBackupManifest> {
  const manifest = await readStudioManifest(snapshotDir);
  const seen = new Set<string>();

  for (const file of manifest.files) {
    const isMedia = MEDIA_PATH_RE.test(file.name);
    const isJson = /^(games|posts|music|media)\.json(?:\.bak)?$/.test(
      file.name,
    );
    if (
      seen.has(file.name) ||
      (!isMedia && path.basename(file.name) !== file.name) ||
      (!isMedia && !isJson)
    ) {
      throw new Error(`invalid studio backup file name: ${file.name}`);
    }
    seen.add(file.name);

    const fullPath = path.join(snapshotDir, file.name);
    if (!(await pathExists(fullPath))) {
      throw new Error(`backup file missing: ${file.name}`);
    }
    const info = await stat(fullPath);
    if (info.size !== file.bytes) {
      throw new Error(`backup file size mismatch: ${file.name}`);
    }
    if ((await sha256File(fullPath)) !== file.sha256) {
      throw new Error(`backup file hash mismatch: ${file.name}`);
    }
    if (isMedia) continue;

    let value: unknown;
    try {
      value = JSON.parse(await readFile(fullPath, "utf8")) as unknown;
    } catch (error) {
      if (file.name.endsWith(".bak")) continue;
      throw new Error(
        `backup file is not valid JSON: ${file.name}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    const validation = validateStudioFile(file.name, value);
    if (!file.name.endsWith(".bak") && !validation.valid) {
      throw new Error(
        `backup file failed schema validation: ${file.name}: ${
          validation.error ?? "unknown error"
        }`,
      );
    }
    if (
      file.name === "music.json" &&
      validation.version !== null &&
      validation.version !== 1
    ) {
      throw new Error("unsupported music store version in backup");
    }
  }

  return manifest;
}

async function writeSidecars(
  archive: string,
  manifest: StudioBackupManifest,
): Promise<{ hash: string; bytes: number }> {
  const hash = await sha256File(archive);
  const info = await stat(archive);
  await writeFile(
    `${archive}.sha256`,
    `${hash}  ${path.basename(archive)}\n`,
    "utf8",
  );
  await writeFile(
    `${archive}.meta.json`,
    `${JSON.stringify(
      {
        file: path.basename(archive),
        sha256: hash,
        bytes: info.size,
        createdAt: new Date().toISOString(),
        manifest,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  return { hash, bytes: info.size };
}

async function copySidecars(source: string, targetDir: string): Promise<void> {
  await copyFile(source, path.join(targetDir, path.basename(source)));
  await copyFile(
    `${source}.sha256`,
    path.join(targetDir, `${path.basename(source)}.sha256`),
  );
  await copyFile(
    `${source}.meta.json`,
    path.join(targetDir, `${path.basename(source)}.meta.json`),
  );
}

export async function pruneStudioSnapshots(
  dir: string,
  keep: number,
): Promise<number> {
  if (keep < 1) return 0;
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return 0;
  }
  const archives = names
    .filter((name) => SNAPSHOT_RE.test(name))
    .sort((a, b) => b.localeCompare(a));
  const stale = archives.slice(keep);
  for (const name of stale) {
    const file = path.join(dir, name);
    await rm(file, { force: true });
    await rm(`${file}.sha256`, { force: true });
    await rm(`${file}.meta.json`, { force: true });
  }
  return stale.length;
}

export interface StudioBackupOptions {
  sourceDir?: string;
  mediaDir?: string;
  backupDir?: string;
  now?: Date;
  env?: NodeJS.ProcessEnv;
  reason?: string;
  offsiteDir?: string | null;
  encrypt?: boolean;
}

export async function runStudioBackup(
  options: StudioBackupOptions = {},
): Promise<StudioBackupResult> {
  const env = options.env ?? process.env;
  const sourceDir = path.resolve(
    options.sourceDir ?? env["STUDIO_DATA_DIR"] ?? "data/studio",
  );
  const mediaSourceDir = path.resolve(
    options.mediaDir ??
      env["STUDIO_MEDIA_DIR"] ??
      path.join(path.dirname(sourceDir), "media"),
  );
  const backupDir = path.resolve(
    options.backupDir ?? studioBackupDir(env),
  );
  const now = options.now ?? new Date();
  const dailyDir = path.join(backupDir, "daily");
  const weeklyDir = path.join(backupDir, "weekly");
  const stagingRoot = path.join(backupDir, "staging");
  const stamp = studioBackupTimestamp(now);
  const suffix = randomUUID().slice(0, 8);
  const base = `studio-${stamp}-${suffix}`;
  const stagingDir = path.join(stagingRoot, base);
  const plainArchive = path.join(stagingRoot, `${base}.tar.gz`);
  const encryptedArchive = `${plainArchive}.age`;
  const recipients = readRecipients(env);
  const shouldEncrypt =
    options.encrypt ?? (recipients.length > 0 || env["STUDIO_BACKUP_REQUIRE_AGE"] === "true");
  if (shouldEncrypt && recipients.length === 0) {
    throw new Error(
      "BACKUP_AGE_RECIPIENT is required when studio backup encryption is enabled",
    );
  }

  const cleanup = async () => {
    await rm(stagingDir, { recursive: true, force: true });
    await rm(plainArchive, { force: true });
    await rm(encryptedArchive, { force: true });
  };

  try {
    if (!(await pathExists(sourceDir))) {
      throw new Error(`studio data directory not found: ${sourceDir}`);
    }
    await mkdir(dailyDir, { recursive: true });
    await mkdir(weeklyDir, { recursive: true });
    await mkdir(stagingRoot, { recursive: true });

    const attempts = await snapshotFiles(sourceDir, stagingDir);
    const mediaNames = await snapshotMedia(
      mediaSourceDir,
      path.join(stagingDir, "media"),
    );
    const files: ManifestFile[] = [];
    for (const name of [
      ...CONTENT_FILES,
      ...CONTENT_FILES.map((item) => `${item}.bak`),
    ]) {
      const file = path.join(stagingDir, name);
      if (!(await pathExists(file))) continue;
      const info = await stat(file);
      const hash = await sha256File(file);
      let validation: Omit<ManifestFile, "name" | "bytes" | "sha256">;
      try {
        const value = JSON.parse(await readFile(file, "utf8")) as unknown;
        validation = validateStudioFile(name, value);
      } catch (error) {
        if (!name.endsWith(".bak")) {
          throw error;
        }
        validation = {
          valid: false,
          version: null,
          records: null,
          error:
            error instanceof Error ? error.message.slice(0, 500) : String(error),
        };
      }
      if (!name.endsWith(".bak") && !validation.valid) {
        throw new Error(
          `studio file failed schema validation: ${name}: ${
            validation.error ?? "unknown error"
          }`,
        );
      }
      files.push({ name, bytes: info.size, sha256: hash, ...validation });
    }

    const mediaIndexFile = path.join(stagingDir, "media.json");
    if (await pathExists(mediaIndexFile)) {
      const mediaIndex = studioContentSchemas.media.parse(
        JSON.parse(await readFile(mediaIndexFile, "utf8")) as unknown,
      );
      for (const item of mediaIndex.items) {
        const expected = `${item.id}.${item.ext}`;
        if (!mediaNames.includes(expected)) {
          throw new Error(`media index references missing file: ${expected}`);
        }
        const file = path.join(stagingDir, "media", expected);
        const info = await stat(file);
        if (info.size !== item.size) {
          throw new Error(`media size mismatch: ${expected}`);
        }
        if ((await sha256File(file)) !== item.sha256) {
          throw new Error(`media hash mismatch: ${expected}`);
        }
      }
    }

    for (const name of mediaNames) {
      const file = path.join(stagingDir, "media", name);
      const info = await stat(file);
      files.push({
        name: `media/${name}`,
        bytes: info.size,
        sha256: await sha256File(file),
        valid: true,
        version: null,
        records: null,
      });
    }

    if (files.length === 0) {
      throw new Error("no studio content files found to back up");
    }

    const manifest: StudioBackupManifest = {
      format: MANIFEST_FORMAT,
      version: MANIFEST_VERSION,
      createdAt: now.toISOString(),
      sourceDir,
      mediaSourceDir,
      appImage: env["YOUJU_IMAGE"] ?? null,
      consistency: { attempts, stable: true },
      files,
    };
    await writeFile(
      path.join(stagingDir, "manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8",
    );

    runCommand("tar", ["-czf", plainArchive, "-C", stagingDir, "."]);
    let finalArchive = plainArchive;
    if (shouldEncrypt) {
      await encryptAge(plainArchive, encryptedArchive, recipients, env);
      await rm(plainArchive, { force: true });
      finalArchive = encryptedArchive;
    }

    const dailyArchive = path.join(dailyDir, path.basename(finalArchive));
    await copyFile(finalArchive, dailyArchive);
    const sidecars = await writeSidecars(dailyArchive, manifest);

    let weekly: string | null = null;
    if (
      env["STUDIO_BACKUP_WEEKLY_FORCE"] === "true" ||
      now.getUTCDay() === 0
    ) {
      weekly = path.join(weeklyDir, path.basename(dailyArchive));
      await copyFile(dailyArchive, weekly);
      await copySidecars(dailyArchive, weeklyDir);
    }

    let offsite: string | null = null;
    const offsiteRoot = options.offsiteDir ?? env["BACKUP_OFFSITE_DIR"];
    if (offsiteRoot) {
      const offsiteDir = path.join(path.resolve(offsiteRoot), "studio");
      await mkdir(offsiteDir, { recursive: true });
      offsite = path.join(offsiteDir, path.basename(dailyArchive));
      await copyFile(dailyArchive, offsite);
      await copySidecars(dailyArchive, offsiteDir);
      if ((await sha256File(offsite)) !== sidecars.hash) {
        throw new Error("offsite studio backup checksum mismatch");
      }
    }

    const pruned = {
      daily: await pruneStudioSnapshots(
        dailyDir,
        Number(env["STUDIO_BACKUP_KEEP_DAILY"] ?? 30),
      ),
      weekly: await pruneStudioSnapshots(
        weeklyDir,
        Number(env["STUDIO_BACKUP_KEEP_WEEKLY"] ?? 8),
      ),
    };

    await cleanup();
    const result: StudioBackupResult = {
      archive: dailyArchive,
      sha256: sidecars.hash,
      bytes: sidecars.bytes,
      manifest,
      weekly,
      offsite,
      pruned,
      encrypted: shouldEncrypt,
    };
    log("studio_backup_succeeded", {
      reason: options.reason ?? "manual",
      archive: dailyArchive,
      bytes: sidecars.bytes,
      encrypted: shouldEncrypt,
      files: files.map((file) => file.name),
      attempts,
      offsite: Boolean(offsite),
      pruned,
    });
    return result;
  } catch (error) {
    await cleanup();
    const reason = error instanceof Error ? error.message : String(error);
    log("studio_backup_failed", { reason });
    await sendAlert({ event: "studio_backup_failed", reason }, env);
    throw error;
  }
}

function parseCounts(stdout: string): {
  games: number;
  posts: number;
  music: number;
  media: number;
} {
  const line = stdout.trim().split(/\r?\n/).pop();
  if (!line) throw new Error("store validation produced no output");
  const parsed = JSON.parse(line) as {
    games?: unknown;
    posts?: unknown;
    music?: unknown;
    media?: unknown;
  };
  if (
    typeof parsed.games !== "number" ||
    typeof parsed.posts !== "number" ||
    typeof parsed.music !== "number" ||
    typeof parsed.media !== "number"
  ) {
    throw new Error("store validation output is invalid");
  }
  return {
    games: parsed.games,
    posts: parsed.posts,
    music: parsed.music,
    media: parsed.media,
  };
}

function validateStore(
  targetDir: string,
  env: NodeJS.ProcessEnv,
): { games: number; posts: number; music: number; media: number } {
  const script =
    env["STUDIO_VALIDATE_SCRIPT"] ?? path.join("scripts", "studio-validate.ts");
  const stdout = runCommand(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["--no-install", "tsx", script],
    {
      cwd: process.cwd(),
      env: { ...env, STUDIO_DATA_DIR: targetDir },
    },
  );
  return parseCounts(stdout);
}

async function existsNonEmpty(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).length > 0;
  } catch {
    return false;
  }
}

export interface StudioRestoreOptions {
  backupPath: string;
  targetDir: string;
  mediaTargetDir?: string;
  identity?: string;
  force?: boolean;
  env?: NodeJS.ProcessEnv;
  keepWorkDir?: boolean;
  workDir?: string;
}

export async function runStudioRestore(
  options: StudioRestoreOptions,
): Promise<StudioRestoreResult> {
  const env = options.env ?? process.env;
  const backupPath = path.resolve(options.backupPath);
  const targetDir = path.resolve(options.targetDir);
  const mediaTargetDir = path.resolve(
    options.mediaTargetDir ??
      env["STUDIO_MEDIA_TARGET_DIR"] ??
      path.join(path.dirname(targetDir), "media"),
  );
  const identity = options.identity ?? env["BACKUP_AGE_IDENTITY"];
  const force = options.force ?? env["RESTORE_FORCE"] === "true";
  if (!(await pathExists(backupPath))) {
    throw new Error(`studio backup not found: ${backupPath}`);
  }
  if (backupPath.endsWith(".age") && !identity) {
    throw new Error("BACKUP_AGE_IDENTITY is required for encrypted backup");
  }

  const workDir = await mkdtemp(
    options.workDir ?? path.join(os.tmpdir(), "youju-studio-restore-"),
  );
  const extractedDir = path.join(workDir, "extract");
  const archive = path.join(workDir, "snapshot.tar.gz");
  const targetExisted = await pathExists(targetDir);
  const mediaTargetExisted = await pathExists(mediaTargetDir);
  const written: string[] = [];
  const writtenMedia: string[] = [];
  let previous: string | null = null;
  let previousMedia: string | null = null;
  let movedTarget = false;
  let movedMedia = false;

  try {
    if (backupPath.endsWith(".age")) {
      await decryptAge(backupPath, archive, identity!, env);
    } else {
      await copyFile(backupPath, archive);
    }

    await mkdir(extractedDir, { recursive: true });
    runCommand("tar", ["-xzf", archive, "-C", extractedDir]);
    const manifest = await validateStudioSnapshot(extractedDir);
    const mediaFiles = manifest.files.filter((file) =>
      file.name.startsWith("media/"),
    );

    if ((await pathExists(targetDir)) && (await existsNonEmpty(targetDir))) {
      if (!force) {
        throw new Error(
          `restore target is not empty: ${targetDir}; set RESTORE_FORCE=true to replace it`,
        );
      }
      previous = `${targetDir}.pre-restore-${studioBackupTimestamp()}`;
      await rename(targetDir, previous);
      movedTarget = true;
    }
    await mkdir(targetDir, { recursive: true });

    if (
      mediaFiles.length > 0 &&
      (await pathExists(mediaTargetDir)) &&
      (await existsNonEmpty(mediaTargetDir))
    ) {
      if (!force) {
        throw new Error(
          `restore media target is not empty: ${mediaTargetDir}; set RESTORE_FORCE=true to replace it`,
        );
      }
      previousMedia = `${mediaTargetDir}.pre-restore-${studioBackupTimestamp()}`;
      await rename(mediaTargetDir, previousMedia);
      movedMedia = true;
    }
    if (mediaFiles.length > 0) {
      await mkdir(mediaTargetDir, { recursive: true });
    }

    for (const file of manifest.files) {
      const source = path.join(extractedDir, file.name);
      if (file.name.startsWith("media/")) {
        const destination = path.join(mediaTargetDir, path.basename(file.name));
        await copyFile(source, destination);
        writtenMedia.push(destination);
      } else {
        const destination = path.join(targetDir, file.name);
        await copyFile(source, destination);
        written.push(destination);
      }
    }

    const validation = validateStore(targetDir, env);
    const result: StudioRestoreResult = {
      target: targetDir,
      mediaTarget: mediaFiles.length > 0 ? mediaTargetDir : null,
      previous,
      previousMedia,
      manifest,
      validation,
    };
    log("studio_restore_succeeded", {
      target: targetDir,
      mediaTarget: result.mediaTarget,
      previous,
      previousMedia,
      files: manifest.files.map((file) => file.name),
      validation,
    });
    return result;
  } catch (error) {
    if (movedTarget && previous) {
      await rm(targetDir, { recursive: true, force: true });
      await rename(previous, targetDir).catch(() => undefined);
    } else if (!targetExisted) {
      await rm(targetDir, { recursive: true, force: true });
    } else {
      for (const file of written) {
        await rm(file, { force: true });
      }
    }

    if (movedMedia && previousMedia) {
      await rm(mediaTargetDir, { recursive: true, force: true });
      await rename(previousMedia, mediaTargetDir).catch(() => undefined);
    } else if (!mediaTargetExisted) {
      await rm(mediaTargetDir, { recursive: true, force: true });
    } else {
      for (const file of writtenMedia) {
        await rm(file, { force: true });
      }
    }

    const reason = error instanceof Error ? error.message : String(error);
    log("studio_restore_failed", { reason });
    await sendAlert({ event: "studio_restore_failed", reason }, env);
    throw error;
  } finally {
    if (!options.keepWorkDir) {
      await rm(workDir, { recursive: true, force: true });
    }
  }
}

export async function checkStudioSnapshot(
  snapshotDir: string,
): Promise<StudioBackupManifest> {
  const manifest = await validateStudioSnapshot(snapshotDir);
  log("studio_snapshot_ok", {
    snapshot: path.resolve(snapshotDir),
    files: manifest.files.map((file) => file.name),
    createdAt: manifest.createdAt,
  });
  return manifest;
}
