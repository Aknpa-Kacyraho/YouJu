import "dotenv/config";
import { prisma } from "../src/platform/db/client";
import {
  closeStaleFinishedRooms,
  deleteEmptyClosedRooms,
  listEmptyClosedRooms,
  listStaleFinishedRooms,
  ROOM_RETENTION,
} from "../src/platform/rooms/retention";

const apply = process.argv.includes("--apply");

async function main(): Promise<void> {
  const now = Date.now();
  const finished = await listStaleFinishedRooms(now);
  const closed = await listEmptyClosedRooms(now);

  if (!apply) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          retention: ROOM_RETENTION,
          finishedCandidates: finished.map((room) => ({
            code: room.code,
            lastActivityAt: room.lastActivityAt.toISOString(),
          })),
          closedCandidates: closed.map((room) => ({
            code: room.code,
            closedAt: room.closedAt.toISOString(),
          })),
          note: "加 --apply 才会修改数据库；匿名用户和反馈本轮只统计，不删除。",
        },
        null,
        2,
      ),
    );
    return;
  }

  const finishedClosed = await closeStaleFinishedRooms(now);
  const emptyClosedRoomsDeleted = await deleteEmptyClosedRooms(now);

  console.log(
    JSON.stringify(
      {
        mode: "apply",
        finishedClosed,
        emptyClosedRoomsDeleted,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error: unknown) => {
    console.error("room retention failed");
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
