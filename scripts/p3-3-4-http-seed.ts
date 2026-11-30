import { writeFileSync } from "node:fs";
import { auth } from "../src/platform/auth/auth";
import { prisma } from "../src/platform/db/client";

const runId = process.env["P3_E2E_RUN_ID"] ?? String(Date.now());
const outputPath = process.env["P3_E2E_SEED_OUT"];
const PASSWORD = "CorrectHorseBattery9!";

async function createAccount(input: {
  index: number;
  role: "ADMIN" | "PLAYER";
  name: string;
}) {
  const email = `p334-http-${runId}-${input.role.toLowerCase()}-${input.index}@example.test`;
  const response = await auth.api.signUpEmail({
    body: {
      email,
      password: PASSWORD,
      name: input.name,
    },
    headers: new Headers({
      "x-forwarded-for": `10.${input.index}.0.1`,
    }),
    asResponse: true,
  });
  if (!response.ok) {
    throw new Error(
      `sign-up failed for ${email}: ${response.status} ${await response.text()}`,
    );
  }
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .filter(Boolean)
    .join("; ");
  const session = await auth.api.getSession({
    headers: new Headers({ cookie }),
  });
  if (!session?.user.id) {
    throw new Error(`session missing for ${email}`);
  }
  if (input.role === "ADMIN") {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { role: "ADMIN" },
    });
  }
  return {
    id: session.user.id,
    email,
    cookie,
  };
}

async function main(): Promise<void> {
  const admin = await createAccount({
    index: 0,
    role: "ADMIN",
    name: "P3-3-4 HTTP 管理员",
  });
  const players = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createAccount({
        index: index + 1,
        role: "PLAYER",
        name: `P3-3-4 HTTP 玩家${index + 1}`,
      }),
    ),
  );
  const outsider = await createAccount({
    index: 5,
    role: "PLAYER",
    name: "P3-3-4 非参与者",
  });

  const output = {
    runId,
    admin,
    players,
    outsider,
  };
  const serialized = JSON.stringify(output, null, 2);
  if (outputPath) writeFileSync(outputPath, serialized, "utf8");
  console.log(serialized);
}

main()
  .catch((error: unknown) => {
    console.error(
      "[p3-3-4-http-seed] failed:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
