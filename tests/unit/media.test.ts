import { describe, expect, it } from "vitest";
import { gameEntries } from "@/content/games";
import { musicEntries } from "@/content/music";
import { detectImage } from "@/lib/media";
import { findMediaReferences } from "@/lib/media-references";

function png(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

function jpeg(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(21);
  buffer.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08], 0);
  buffer.writeUInt16BE(height, 7);
  buffer.writeUInt16BE(width, 9);
  buffer[11] = 3;
  return buffer;
}

function webp(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(30);
  buffer.write("RIFF", 0, "ascii");
  buffer.write("WEBP", 8, "ascii");
  buffer.write("VP8X", 12, "ascii");
  buffer.writeUIntLE(width - 1, 24, 3);
  buffer.writeUIntLE(height - 1, 27, 3);
  return buffer;
}

describe("media detection", () => {
  it("detects PNG, JPEG and WebP dimensions from signatures", () => {
    expect(detectImage(png(320, 180))).toMatchObject({
      ext: "png",
      mime: "image/png",
      width: 320,
      height: 180,
    });
    expect(detectImage(jpeg(640, 360))).toMatchObject({
      ext: "jpg",
      mime: "image/jpeg",
      width: 640,
      height: 360,
    });
    expect(detectImage(webp(800, 450))).toMatchObject({
      ext: "webp",
      mime: "image/webp",
      width: 800,
      height: 450,
    });
  });

  it("rejects unknown or too-small images", () => {
    expect(() => detectImage(Buffer.from("not-an-image"))).toThrow(
      /JPEG、PNG、WebP/,
    );
    expect(() => detectImage(png(8, 8))).toThrow(/尺寸/);
  });
});

describe("media references", () => {
  it("finds game covers/screenshots and music covers", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const game = {
      ...gameEntries[0]!,
      cover: `/media/${id}`,
      screenshots: [`/hub/keep.webp`, `/media/${id}`],
    };
    const music = { ...musicEntries[0]!, cover: `/media/${id}` };

    const references = findMediaReferences(id, [game], [music]);
    expect(references).toHaveLength(3);
    expect(references[0]).toContain("封面");
    expect(references[1]).toContain("截图");
    expect(references[2]).toContain("音乐");
  });
});
