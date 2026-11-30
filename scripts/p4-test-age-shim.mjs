import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const args = process.argv.slice(2);

function valueAfter(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function lastInput() {
  const valueFlags = new Set(["-r", "-o", "-i"]);
  const rest = [];
  for (let index = 0; index < args.length; index += 1) {
    if (valueFlags.has(args[index])) {
      index += 1;
      continue;
    }
    rest.push(args[index]);
  }
  return rest[rest.length - 1];
}

if (args.includes("--version")) {
  console.log("age test double 1");
  process.exit(0);
}

const decrypt = args.includes("-d");
const input = lastInput();
const output = valueAfter("-o");

try {
  if (!decrypt) {
    const recipient = valueAfter("-r");
    if (!recipient?.startsWith("age1") || !output || !input) {
      throw new Error("usage: age -r <recipient> -o <out> <in>");
    }
    const key = Buffer.from(recipient.slice(4), "hex");
    if (key.length !== 32) throw new Error("invalid test recipient");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(readFileSync(input)),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    writeFileSync(
      output,
      `age-encryption.org/v1\nTESTAGE\n${iv.toString("base64")}\n${tag.toString("base64")}\n${ciphertext.toString("base64")}\n`,
    );
  } else {
    const identityFile = valueAfter("-i");
    if (!identityFile || !output || !input) {
      throw new Error("usage: age -d -i <identity> -o <out> <in>");
    }
    const identity = readFileSync(identityFile, "utf8").trim();
    if (!identity.startsWith("TESTAGE-")) {
      throw new Error("invalid test identity");
    }
    const key = Buffer.from(identity.slice("TESTAGE-".length), "hex");
    if (key.length !== 32) throw new Error("invalid test identity");
    const [ageHeader, header, ivText, tagText, ciphertextText] = readFileSync(
      input,
      "utf8",
    )
      .trim()
      .split("\n");
    if (ageHeader !== "age-encryption.org/v1" || header !== "TESTAGE") {
      throw new Error("invalid test backup");
    }
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivText, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tagText, "base64"));
    writeFileSync(
      output,
      Buffer.concat([
        decipher.update(Buffer.from(ciphertextText, "base64")),
        decipher.final(),
      ]),
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
