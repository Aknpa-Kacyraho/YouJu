import "dotenv/config";
import { auth } from "../src/platform/auth/auth";
import { writeAdminAudit } from "../src/platform/audit/log";
import { prisma } from "../src/platform/db/client";

async function main(): Promise<void> {
  const [rawEmail, rawName] = process.argv.slice(2);
  const email = rawEmail?.trim().toLowerCase();
  const name = rawName?.trim();

  if (!email || !name) {
    console.error(
      "usage: npm run admin:create -- <email> <display-name>\n" +
        "new user also needs ADMIN_PASSWORD (>= 10 chars) in the environment",
    );
    process.exitCode = 1;
    return;
  }

  let user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    const password = process.env["ADMIN_PASSWORD"];
    if (!password || password.length < 10) {
      throw new Error(
        "ADMIN_PASSWORD is required for a new admin (at least 10 characters)",
      );
    }

    await auth.api.signUpEmail({
      body: { email, password, name },
    });

    user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new Error("Better Auth user creation did not persist a user");
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.user.update({
      where: { id: user.id },
      data: { role: "ADMIN", status: "ACTIVE" },
    });

    // CLI 创建会顺带生成 Session；清除它，避免留下未知的登录态。
    await tx.session.deleteMany({ where: { userId: user.id } });

    await writeAdminAudit(
      {
        actorId: user.id,
        action: user.role === "ADMIN" ? "ADMIN_ROLE_ENSURED" : "ADMIN_BOOTSTRAPPED",
        targetType: "User",
        targetId: user.id,
        detail: null,
      },
      tx,
    );

    return result;
  });

  console.log(`admin ready: ${updated.email} (${updated.id})`);
  console.log(
    "next: sign in and bind TOTP at /admin/security before using admin APIs.",
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      "admin bootstrap failed:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
