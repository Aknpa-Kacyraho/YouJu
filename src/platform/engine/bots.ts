import { prisma } from "@/platform/db/client";

export const PRACTICE_BOT_USER_ID = "bot-auction";
const PRACTICE_BOT_EMAIL = "bot+auction@youju.invalid";
const PRACTICE_BOT_NAME = "练习对手（机器人）";

export function isPracticeBot(userId: string): boolean {
  return userId === PRACTICE_BOT_USER_ID;
}

/** 练习局专用系统用户；没有密码/账号，不能被登录。 */
export async function ensurePracticeBotUser(): Promise<string> {
  await prisma.user.upsert({
    where: { id: PRACTICE_BOT_USER_ID },
    update: { name: PRACTICE_BOT_NAME },
    create: {
      id: PRACTICE_BOT_USER_ID,
      name: PRACTICE_BOT_NAME,
      email: PRACTICE_BOT_EMAIL,
      emailVerified: false,
      isAnonymous: false,
      role: "PLAYER",
      status: "ACTIVE",
    },
  });
  return PRACTICE_BOT_USER_ID;
}
