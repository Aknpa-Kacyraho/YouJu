import "dotenv/config";
import { prisma } from "../src/platform/db/client";

const label = "p0-persist-check";
const mode = process.argv[2];

async function main() {
  if (mode === "write") {
    await prisma.systemCheck.deleteMany({ where: { label } });
    const created = await prisma.systemCheck.create({
      data: {
        label,
        payload: { note: "survives process restart", count: 1 },
      },
    });
    console.log(`wrote ${created.id}`);
    return;
  }

  if (mode === "read") {
    const found = await prisma.systemCheck.findFirstOrThrow({
      where: { label },
      orderBy: { createdAt: "desc" },
    });
    console.log(`read ${found.id}: ${JSON.stringify(found.payload)}`);
    return;
  }

  if (mode === "cleanup") {
    const result = await prisma.systemCheck.deleteMany({ where: { label } });
    console.log(`cleaned ${result.count}`);
    return;
  }

  throw new Error("usage: tsx scripts/persist-check.ts write|read|cleanup");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
