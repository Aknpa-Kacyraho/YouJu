#!/usr/bin/env node
/**
 * ComfyUI img2img 表情差分脚本（开发用）
 *
 * 用法：
 *   node scripts/gen-expression.mjs --input lysia_half.png --expression happy --seed 101 --denoise 0.4
 *
 * 前置：把母版图片复制到 ComfyUI/input/ 目录，文件名与 --input 一致。
 */

import { basename } from "node:path";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i];
  const value = process.argv[i + 1];
  if (key?.startsWith("--")) args.set(key.slice(2), value);
}

const input = args.get("input") ?? "lysia_half.png";
const expression = args.get("expression") ?? "happy";
const seed = Number(args.get("seed") ?? 20261221);
const denoise = Number(args.get("denoise") ?? 0.42);
const width = Number(args.get("width") ?? 832);
const height = Number(args.get("height") ?? 1024);
const ckpt = args.get("ckpt") ?? "animagine-xl-4.0.safetensors";
const name = args.get("name") ?? "lysia";

const EXPRESSION_TAGS = {
  normal: "gentle smile, calm expression",
  happy: "happy, open mouth, smiling, blush",
  troubled: "worried, frown, pout, eyebrows down",
  surprised: "surprised, wide eyes, open mouth",
};

const expressionTags = EXPRESSION_TAGS[expression];
if (!expressionTags) {
  throw new Error(`Unknown expression: ${expression}`);
}

const basePrompt =
  args.get("prompt") ??
  "1girl, solo, elf, pointy ears, long blonde hair, side braid, green eyes, fair skin, white long-sleeve shirt, green corset vest, brown leather belt, leather pouch, dark skirt, guild emblem brooch, small leaf earrings, upper body, looking at viewer, wooden guild reception hall background, warm lighting, masterpiece, best quality, very aesthetic, absurdres";

const negative =
  args.get("negative") ??
  "lowres, bad anatomy, bad hands, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, text, logo, blurry, child, loli, nsfw, multiple girls, weapon, armor, cape";

const workflow = {
  3: {
    class_type: "KSampler",
    inputs: {
      seed,
      steps: 28,
      cfg: 5.5,
      sampler_name: "dpmpp_2m",
      scheduler: "karras",
      denoise,
      model: ["4", 0],
      positive: ["6", 0],
      negative: ["7", 0],
      latent_image: ["5", 0],
    },
  },
  4: {
    class_type: "CheckpointLoaderSimple",
    inputs: { ckpt_name: ckpt },
  },
  5: {
    class_type: "VAEEncode",
    inputs: { pixels: ["10", 0], vae: ["4", 2] },
  },
  6: {
    class_type: "CLIPTextEncode",
    inputs: { text: `${basePrompt}, ${expressionTags}`, clip: ["4", 1] },
  },
  7: {
    class_type: "CLIPTextEncode",
    inputs: { text: negative, clip: ["4", 1] },
  },
  8: {
    class_type: "VAEDecode",
    inputs: { samples: ["3", 0], vae: ["4", 2] },
  },
  9: {
    class_type: "SaveImage",
    inputs: {
      filename_prefix: `starfall/${name}_${expression}_${basename(input, ".png")}`,
      images: ["8", 0],
    },
  },
  10: {
    class_type: "LoadImage",
    inputs: { image: input },
  },
};

const base = "http://127.0.0.1:8188";

async function main() {
  const health = await fetch(`${base}/system_stats`);
  if (!health.ok) throw new Error(`ComfyUI not healthy: ${health.status}`);

  const response = await fetch(`${base}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow, client_id: `starfall-expr-${Date.now()}` }),
  });
  if (!response.ok) {
    throw new Error(`prompt failed: ${response.status} ${await response.text()}`);
  }
  const { prompt_id: promptId } = await response.json();
  console.log(`queued ${expression} prompt_id=${promptId}`);

  const deadline = Date.now() + 10 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const historyResponse = await fetch(`${base}/history/${promptId}`);
    if (!historyResponse.ok) continue;
    const history = await historyResponse.json();
    const entry = history[promptId];
    if (!entry) continue;
    if (entry.status?.status_str === "error") {
      throw new Error(`execution error: ${JSON.stringify(entry.status)}`);
    }
    const images = [];
    for (const node of Object.values(entry.outputs ?? {})) {
      for (const image of node.images ?? []) images.push(image);
    }
    if (images.length > 0) {
      console.log(JSON.stringify({ expression, promptId, images }, null, 2));
      return;
    }
  }
  throw new Error("timed out waiting for ComfyUI");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
