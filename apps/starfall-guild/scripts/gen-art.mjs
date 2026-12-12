#!/usr/bin/env node
/**
 * ComfyUI 文生图脚本（开发用，不进入构建）
 *
 * 用法：
 *   node scripts/gen-art.mjs --prompt "..." --negative "..." --seed 123 --width 832 --height 1216 --steps 30 --batch 1 --prefix starfall/lysia
 *
 * 依赖本机 ComfyUI: http://127.0.0.1:8188
 */

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i];
  const value = process.argv[i + 1];
  if (key?.startsWith("--")) args.set(key.slice(2), value);
}

const mode = args.get("mode") ?? "full";
const compositionPositive = {
  full: "full body, standing, feet, shoes, standing on wooden floor, from head to toe, full body visible, in frame, uncropped, wide shot, centered composition",
  half: "upper body, standing, from waist up, in frame, uncropped",
  portrait: "portrait, close-up, face focus, in frame, uncropped",
  icon: "game item icon, centered composition, simple background, no text",
  scene:
    "wide shot, interior, no people, centered composition, cinematic lighting",
  none: "",
};
const compositionNegative = {
  full: "cropped, cut off, out of frame, missing feet, missing head, feet out of frame, head out of frame, cropped legs, close-up, portrait, upper body, cowboy shot, bad feet",
  half: "cropped head, missing head, out of frame, bad feet",
  portrait: "cropped head, missing head, out of frame",
  icon: "text, watermark, logo, multiple objects, cluttered, full body, person, character, hands, abstract, pattern, texture, frame, border, collage",
  scene: "person, character, crowd, text, watermark, logo, cropped",
  none: "",
};

const basePrompt =
  args.get("prompt") ??
  "1girl, solo, elf, pointy ears, long blonde hair, side braid, green eyes, fair skin, white long-sleeve shirt, green corset vest, brown leather belt, leather pouch, dark skirt, dark boots, guild emblem brooch, small leaf earrings, looking at viewer, gentle smile, fantasy guild reception hall background, wooden counter, warm lighting, masterpiece, best quality, very aesthetic, absurdres";
const baseNegative =
  args.get("negative") ??
  "lowres, bad anatomy, bad hands, missing fingers, extra digit, fewer digits, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, text, logo, blurry, child, loli, nsfw, multiple girls, weapon, armor, cape";
const prompt = [basePrompt, compositionPositive[mode]]
  .filter(Boolean)
  .join(", ");
const negative = [compositionNegative[mode], baseNegative]
  .filter(Boolean)
  .join(", ");
const seed = Number(args.get("seed") ?? 20261211);
const width = Number(args.get("width") ?? 832);
const height = Number(args.get("height") ?? 1216);
const steps = Number(args.get("steps") ?? 30);
const cfg = Number(args.get("cfg") ?? 6);
const batch = Number(args.get("batch") ?? 1);
const prefix = args.get("prefix") ?? "starfall/lysia";
const ckpt = args.get("ckpt") ?? "animagine-xl-4.0.safetensors";

const workflow = {
  3: {
    class_type: "KSampler",
    inputs: {
      seed,
      steps,
      cfg,
      sampler_name: "dpmpp_2m",
      scheduler: "karras",
      denoise: 1,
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
    class_type: "EmptyLatentImage",
    inputs: { width, height, batch_size: batch },
  },
  6: {
    class_type: "CLIPTextEncode",
    inputs: { text: prompt, clip: ["4", 1] },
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
    inputs: { filename_prefix: prefix, images: ["8", 0] },
  },
};

const base = "http://127.0.0.1:8188";

async function main() {
  const health = await fetch(`${base}/system_stats`);
  if (!health.ok) throw new Error(`ComfyUI not healthy: ${health.status}`);

  const response = await fetch(`${base}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow, client_id: `starfall-${Date.now()}` }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`prompt failed: ${response.status} ${text}`);
  }
  const { prompt_id: promptId } = await response.json();
  console.log(`queued prompt_id=${promptId}`);

  const deadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const historyResponse = await fetch(`${base}/history/${promptId}`);
    if (!historyResponse.ok) continue;
    const history = await historyResponse.json();
    const entry = history[promptId];
    if (!entry) continue;
    if (entry.status?.status_str === "error") {
      throw new Error(`ComfyUI execution error: ${JSON.stringify(entry.status)}`);
    }
    const images = [];
    for (const node of Object.values(entry.outputs ?? {})) {
      for (const image of node.images ?? []) images.push(image);
    }
    if (images.length > 0) {
      console.log(JSON.stringify({ promptId, images }, null, 2));
      return;
    }
  }
  throw new Error("timed out waiting for ComfyUI");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
