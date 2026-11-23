import { prisma } from "@/platform/db/client";

export async function resetDatabase(): Promise<void> {
  await prisma.$transaction([
    prisma.chatMessage.deleteMany(),
    prisma.roomMember.deleteMany(),
    prisma.room.deleteMany(),
    prisma.adminAuditLog.deleteMany(),
    prisma.guestLink.deleteMany(),
    prisma.inviteRedemption.deleteMany(),
    prisma.inviteCode.deleteMany(),
    prisma.session.deleteMany(),
    prisma.account.deleteMany(),
    prisma.user.deleteMany(),
    prisma.systemCheck.deleteMany(),
  ]);
}

export async function createTestUser(input: {
  email: string;
  name?: string;
  role?: "PLAYER" | "ADMIN";
  status?: "ACTIVE" | "SUSPENDED";
  isAnonymous?: boolean;
}) {
  return prisma.user.create({
    data: {
      id: crypto.randomUUID(),
      email: input.email.toLowerCase(),
      name: input.name ?? "Test User",
      role: input.role ?? "PLAYER",
      status: input.status ?? "ACTIVE",
      isAnonymous: input.isAnonymous ?? false,
    },
  });
}
