import "dotenv/config";
import { prisma } from "../src/platform/db/client";

const label = `verify-${crypto.randomUUID()}`;

async function main() {
  const payload = {
    text: "游局",
    number: 42,
    nested: { flag: true, list: [1, 2, 3] },
  };

  const created = await prisma.systemCheck.create({
    data: { label, payload },
  });

  const found = await prisma.systemCheck.findUniqueOrThrow({
    where: { id: created.id },
  });

  if (JSON.stringify(found.payload) !== JSON.stringify(payload)) {
    throw new Error("JSON payload mismatch after read");
  }

  await prisma.systemCheck.delete({ where: { id: created.id } });
  console.log("SQLite Json round-trip: OK");
}

main()
  .catch((error: unknown) => {
    console.error("SQLite Json round-trip: FAILED");
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
