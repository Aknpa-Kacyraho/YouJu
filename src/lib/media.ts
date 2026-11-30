import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/lib/errors";
import {
  readMediaStore,
  studioMediaDir,
  type MediaItem,
  writeMedia,
} from "@/lib/site-content";

export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;
export const MEDIA_MIN_EDGE = 32;
export const MEDIA_MAX_EDGE = 10_000;
export const MEDIA_MAX_PIXELS = 40_000_000;

export interface DetectedImage {
  ext: MediaItem["ext"];
  mime: MediaItem["mime"];
  width: number;
  height: number;
}

function readUInt24LE(buffer: Buffer, offset: number): number {
  return (
    buffer[offset]! | (buffer[offset + 1]! << 8) | (buffer[offset + 2]! << 16)
  );
}

function detectPng(buffer: Buffer): DetectedImage | null {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(signature)) {
    return null;
  }
  return {
    ext: "png",
    mime: "image/png",
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function detectJpeg(buffer: Buffer): DetectedImage | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1]!;
    offset += 2;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > buffer.length) return null;
    const length = buffer.readUInt16BE(offset);
    if (length < 2 || offset + length > buffer.length) return null;
    const sof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (sof && length >= 7) {
      return {
        ext: "jpg",
        mime: "image/jpeg",
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5),
      };
    }
    offset += length;
  }
  return null;
}

function detectWebp(buffer: Buffer): DetectedImage | null {
  if (
    buffer.length < 30 ||
    buffer.subarray(0, 4).toString("ascii") !== "RIFF" ||
    buffer.subarray(8, 12).toString("ascii") !== "WEBP"
  ) {
    return null;
  }
  const chunk = buffer.subarray(12, 16).toString("ascii");
  if (chunk === "VP8X") {
    return {
      ext: "webp",
      mime: "image/webp",
      width: 1 + readUInt24LE(buffer, 24),
      height: 1 + readUInt24LE(buffer, 27),
    };
  }
  if (chunk === "VP8 ") {
    if (buffer.length < 30 || buffer.readUIntLE(23, 3) !== 0x2a019d) {
      return null;
    }
    return {
      ext: "webp",
      mime: "image/webp",
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
    };
  }
  if (chunk === "VP8L") {
    if (buffer.length < 25 || buffer[20] !== 0x2f) return null;
    const bits =
      buffer[21]! |
      (buffer[22]! << 8) |
      (buffer[23]! << 16) |
      (buffer[24]! << 24);
    return {
      ext: "webp",
      mime: "image/webp",
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }
  return null;
}

export function detectImage(buffer: Buffer): DetectedImage {
  const detected =
    detectPng(buffer) ?? detectJpeg(buffer) ?? detectWebp(buffer) ?? null;
  if (!detected) {
    throw new AppError(
      "VALIDATION_FAILED",
      415,
      "只支持 JPEG、PNG、WebP 图片",
    );
  }
  const { width, height } = detected;
  if (
    width < MEDIA_MIN_EDGE ||
    height < MEDIA_MIN_EDGE ||
    width > MEDIA_MAX_EDGE ||
    height > MEDIA_MAX_EDGE ||
    width * height > MEDIA_MAX_PIXELS
  ) {
    throw new AppError(
      "VALIDATION_FAILED",
      415,
      "图片尺寸不在允许范围内",
    );
  }
  return detected;
}

export function mediaUrl(id: string): string {
  return `/media/${id}`;
}

export function mediaPath(item: Pick<MediaItem, "id" | "ext">): string {
  return path.join(studioMediaDir, `${item.id}.${item.ext}`);
}

export async function readMediaStoreOrThrow(): Promise<MediaItem[]> {
  const store = await readMediaStore();
  if (store.status === "invalid") {
    throw new AppError(
      "CONFLICT",
      409,
      "media.json 已损坏，请先修复后再操作",
    );
  }
  return store.items;
}

export async function findMedia(id: string): Promise<MediaItem | null> {
  const items = await readMediaStoreOrThrow();
  return items.find((item) => item.id === id) ?? null;
}

export async function createMedia(
  body: ReadableStream<Uint8Array> | null,
  contentLength: number | null,
  contentType: string | null,
): Promise<MediaItem> {
  const declared = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(declared)) {
    throw new AppError(
      "VALIDATION_FAILED",
      415,
      "只支持 JPEG、PNG、WebP 图片",
    );
  }
  if (!body) {
    throw new AppError("VALIDATION_FAILED", 400, "缺少文件内容");
  }
  if (contentLength !== null && contentLength > MEDIA_MAX_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE", 413, "图片不能超过 5 MiB");
  }

  const items = await readMediaStoreOrThrow();
  if (items.length >= 2000) {
    throw new AppError("CONFLICT", 409, "媒体数量已达上限");
  }

  await mkdir(studioMediaDir, { recursive: true });
  const id = randomUUID();
  const temp = path.join(studioMediaDir, `.upload-${id}.tmp`);
  const chunks: Buffer[] = [];
  let size = 0;
  let tooLarge = false;
  const reader = body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > MEDIA_MAX_BYTES) {
        tooLarge = true;
        break;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  if (tooLarge) {
    throw new AppError("PAYLOAD_TOO_LARGE", 413, "图片不能超过 5 MiB");
  }
  if (size === 0) {
    throw new AppError("VALIDATION_FAILED", 400, "文件为空");
  }

  const buffer = Buffer.concat(chunks);
  const detected = detectImage(buffer);
  const finalPath = path.join(studioMediaDir, `${id}.${detected.ext}`);
  await writeFile(temp, buffer, { flag: "wx" });
  await rename(temp, finalPath);

  const item: MediaItem = {
    id,
    ext: detected.ext,
    mime: detected.mime,
    size,
    width: detected.width,
    height: detected.height,
    sha256: createHash("sha256").update(buffer).digest("hex"),
    createdAt: new Date().toISOString(),
  };

  try {
    await writeMedia([...items, item]);
  } catch (error) {
    await rm(finalPath, { force: true });
    throw error;
  }
  return item;
}

export async function deleteMedia(id: string): Promise<MediaItem> {
  const items = await readMediaStoreOrThrow();
  const item = items.find((candidate) => candidate.id === id);
  if (!item) {
    throw new AppError("NOT_FOUND", 404, "媒体不存在");
  }
  await writeMedia(items.filter((candidate) => candidate.id !== id));
  await rm(mediaPath(item), { force: true });
  return item;
}

export async function mediaStats(
  item: MediaItem,
): Promise<{ exists: boolean; bytes: number }> {
  try {
    const info = await stat(mediaPath(item));
    return { exists: true, bytes: info.size };
  } catch {
    return { exists: false, bytes: 0 };
  }
}

export function mediaStream(item: MediaItem): ReturnType<typeof createReadStream> {
  return createReadStream(mediaPath(item));
}

export async function readMediaBytes(item: MediaItem): Promise<Buffer> {
  return readFile(mediaPath(item));
}
