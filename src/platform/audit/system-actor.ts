import { ROLE, USER_STATUS } from "@/platform/auth/constants";
import { prisma } from "@/platform/db/client";

export const SYSTEM_ACTOR_ID = "system";
export const SYSTEM_ACTOR_EMAIL = "system@youju.invalid";

const EXPECTED_SYSTEM_ACTOR = {
  name: "SYSTEM",
  email: SYSTEM_ACTOR_EMAIL,
  isAnonymous: false,
  role: ROLE.PLAYER,
  status: USER_STATUS.SUSPENDED,
} as const;

function assertExpectedActor(input: {
  name: string;
  email: string;
  isAnonymous: boolean;
  role: string;
  status: string;
}): void {
  if (
    input.name !== EXPECTED_SYSTEM_ACTOR.name ||
    input.email !== EXPECTED_SYSTEM_ACTOR.email ||
    input.isAnonymous !== EXPECTED_SYSTEM_ACTOR.isAnonymous ||
    input.role !== EXPECTED_SYSTEM_ACTOR.role ||
    input.status !== EXPECTED_SYSTEM_ACTOR.status
  ) {
    throw new Error(
      "SYSTEM actor exists but has unexpected attributes; refusing to overwrite",
    );
  }
}

/**
 * 系统恢复审计必须有明确的 SYSTEM actor，不能借用锁定管理员或游戏创建者。
 * 已存在但属性不符时拒绝启动，不静默覆盖。
 */
export async function ensureSystemActor(): Promise<string> {
  const existing = await prisma.user.findUnique({
    where: { id: SYSTEM_ACTOR_ID },
    select: {
      name: true,
      email: true,
      isAnonymous: true,
      role: true,
      status: true,
    },
  });
  if (existing) {
    assertExpectedActor(existing);
    return SYSTEM_ACTOR_ID;
  }

  try {
    await prisma.user.create({
      data: {
        id: SYSTEM_ACTOR_ID,
        email: SYSTEM_ACTOR_EMAIL,
        emailVerified: false,
        isAnonymous: false,
        name: EXPECTED_SYSTEM_ACTOR.name,
        role: EXPECTED_SYSTEM_ACTOR.role,
        status: EXPECTED_SYSTEM_ACTOR.status,
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      const raced = await prisma.user.findUnique({
        where: { id: SYSTEM_ACTOR_ID },
        select: {
          name: true,
          email: true,
          isAnonymous: true,
          role: true,
          status: true,
        },
      });
      if (raced) {
        assertExpectedActor(raced);
        return SYSTEM_ACTOR_ID;
      }
    }
    throw error;
  }

  return SYSTEM_ACTOR_ID;
}
