import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

export default async function setup(): Promise<void> {
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`data/test.db${suffix}`, { force: true });
  }

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: "file:./data/test.db" },
    stdio: "inherit",
  });
}
