import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const outputIndex = args.indexOf("-o");
const output = outputIndex >= 0 ? args[outputIndex + 1] : undefined;
if (!output) {
  console.error("usage: age-keygen -o <identity-file>");
  process.exit(1);
}
const secret = randomBytes(32).toString("hex");
writeFileSync(output, `TESTAGE-${secret}\n`, { mode: 0o600 });
console.log(`Public key: age1${secret}`);
