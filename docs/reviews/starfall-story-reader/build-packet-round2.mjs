import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const read = (relative) => readFile(resolve(root, relative), "utf8");

function between(source, start) {
  const from = source.indexOf(start);
  if (from < 0) throw new Error(`start not found: ${start}`);
  return source.slice(from);
}

function lines(source, startLine, endLine) {
  return source.split("\n").slice(startLine - 1, endLine).join("\n");
}

const [template, storyReader, characterModal, model] = await Promise.all([
  read("docs/reviews/starfall-story-reader/packet-round2-template.md"),
  read("apps/starfall-guild/src/components/StoryReader.tsx"),
  read("apps/starfall-guild/src/components/CharacterStoryModal.tsx"),
  read("apps/starfall-game-core/src/story/model.ts"),
]);

const replacements = {
  StoryReader: storyReader.trim(),
  CharacterAct: between(
    characterModal,
    "  const firstBeat = activeAct.beats[0];",
  ).trim(),
  Types: lines(model, 27, 72).trim(),
};

let packet = template;
for (const [key, value] of Object.entries(replacements)) {
  packet = packet.replace(`{{${key}}}`, value);
}
if (/\{\{[A-Za-z]+\}\}/.test(packet)) {
  throw new Error("unreplaced placeholder remains");
}

const output = resolve(here, "packet-round2.md");
await writeFile(output, packet, "utf8");
console.log(`${output}\n${packet.length} chars`);
