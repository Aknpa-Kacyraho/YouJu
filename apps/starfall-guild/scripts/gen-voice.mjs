#!/usr/bin/env node
/**
 * AivisSpeech 语音生成（开发用）
 *
 * 策略：只有 SSR / UR 角色配音；SR/R 不出声。
 * 前置：AivisSpeech-Engine 运行在 http://127.0.0.1:10101
 * 用法：node scripts/gen-voice.mjs
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const base = "http://127.0.0.1:10101";

const CAST = {
  hoshiori: {
    speaker: 1431611904, // まい
    lines: {
      recruit: "星織です。この公会の星を、見守っています。",
      greeting_01: "今日も、星がきれいですね。",
      greeting_02: "星の導きが、ありますように。",
      click_01: "ふふ、集まりましたね。",
      click_02: "星が、少し近づきました。",
      affection_01: "あなたのそばは、あたたかいです。",
      story_01: "私がここにいる理由……星に聞いてみますか？",
    },
  },
  evelyn: {
    speaker: 888753763, // まお・おちつき
    lines: {
      recruit: "伊芙琳よ。星々の導きが、あなたに届きますように。",
      greeting_01: "今夜の星は綺麗ね。少しだけ、観測に付き合ってくれる？",
      greeting_02: "星の配置は良好。けれど、最後に未来を選ぶのはあなたよ。",
      click_01: "ふふ、そんなに見つめて……私の星図に何か秘密でも？",
      click_02: "観測精度が上がったわ。これなら、もっと遠くまで見通せそうね。",
      affection_01: "あなたと過ごす時間は、私の予測にはなかったものね。",
      story_01: "未来が見えなくても大丈夫。今ここにいることは、確かなのだから。",
    },
  },
};

async function synthesize(text, speaker) {
  const queryResponse = await fetch(
    `${base}/audio_query?text=${encodeURIComponent(text)}&speaker=${speaker}`,
    { method: "POST" },
  );
  if (!queryResponse.ok) {
    throw new Error(`audio_query failed: ${queryResponse.status}`);
  }
  const query = await queryResponse.json();
  query.speedScale = 0.95;
  query.volumeScale = 1.0;

  const synthResponse = await fetch(`${base}/synthesis?speaker=${speaker}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query),
  });
  if (!synthResponse.ok) {
    throw new Error(`synthesis failed: ${synthResponse.status}`);
  }
  return Buffer.from(await synthResponse.arrayBuffer());
}

async function main() {
  for (const [characterId, character] of Object.entries(CAST)) {
    for (const [event, text] of Object.entries(character.lines)) {
      const audio = await synthesize(text, character.speaker);
      const output = join(
        root,
        "public",
        "art",
        "audio",
        "ja-JP",
        characterId,
        `${event}.wav`,
      );
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, audio);
      console.log(
        `${characterId}/${event}.wav ${Math.round(audio.length / 1024)}KB`,
      );
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
