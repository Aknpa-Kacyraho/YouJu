import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");

async function read(relative) {
  return readFile(resolve(root, relative), "utf8");
}

function between(source, start, end) {
  const from = source.indexOf(start);
  if (from < 0) throw new Error(`start not found: ${start}`);
  const to = end ? source.indexOf(end, from) : -1;
  return source.slice(from, to < 0 ? undefined : to);
}

function lines(source, startLine, endLine) {
  return source.split("\n").slice(startLine - 1, endLine).join("\n");
}

const [template, storyReader, characterModal, shortStory, model, act1] =
  await Promise.all([
    read("docs/reviews/starfall-story-reader/packet-template.md"),
    read("apps/starfall-guild/src/components/StoryReader.tsx"),
    read("apps/starfall-guild/src/components/CharacterStoryModal.tsx"),
    read("apps/starfall-guild/src/components/ShortStoryModal.tsx"),
    read("apps/starfall-game-core/src/story/model.ts"),
    read("apps/starfall-game-core/src/story/hoshiori-act1.ts"),
  ]);

const replacements = {
  StoryReader: storyReader.trim(),
  CharacterAct: between(
    characterModal,
    "  const firstBeat = activeAct.beats[0];",
  ).trim(),
  ShortStory: shortStory.trim(),
  Types: lines(model, 27, 72).trim(),
  SampleLines: lines(act1, 11, 46).trim(),
};

let packet = template;
for (const [key, value] of Object.entries(replacements)) {
  packet = packet.replace(`{{${key}}}`, value);
}

if (/\{\{[A-Za-z]+\}\}/.test(packet)) {
  throw new Error("unreplaced placeholder remains");
}

const output = resolve(here, "packet-round1.md");
await writeFile(output, packet, "utf8");
await mkdir(resolve(here), { recursive: true });
console.log(`${output}\n${packet.length} chars`);
