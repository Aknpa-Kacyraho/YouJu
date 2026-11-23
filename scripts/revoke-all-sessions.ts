import "dotenv/config";
import { prisma } from "../src/platform/db/client";

async function main(): Promise<void> {
  const count = await prisma.session.deleteMany();
  console.log(`revoked ${count.count} sessions`);
  console.log("all existing session cookies are now invalid");
}

main()
  .catch((error: unknown) => {
    console.error(
      "revoke failed:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
