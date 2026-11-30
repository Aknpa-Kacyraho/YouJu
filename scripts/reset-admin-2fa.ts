import "dotenv/config";
import { resetAdminTotp } from "../src/platform/auth/totp";
import { prisma } from "../src/platform/db/client";

async function main(): Promise<void> {
  const email = process.argv[2]?.trim().toLowerCase();

  if (!email) {
    console.error("usage: npm run admin:reset-2fa -- <admin-email>");
    process.exitCode = 1;
    return;
  }

  const result = await resetAdminTotp(email);
  console.log(
    `TOTP reset for ${result.email}; revoked sessions: ${result.revokedSessions}`,
  );
  console.log("The admin must sign in and bind TOTP again at /admin/security.");
}

main()
  .catch((error: unknown) => {
    console.error(
      "admin TOTP reset failed:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
