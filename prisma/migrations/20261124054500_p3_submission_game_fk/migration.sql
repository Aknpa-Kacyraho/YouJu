-- P3-1 integrity fix: ensure Submission's day and player belong to the same Game.
-- The P3 tables are new and normally empty; this INSERT also preserves any rows
-- created during development by deriving gameId from the linked GameDay.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Submission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "dayId" TEXT NOT NULL,
    "gamePlayerId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Submission_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Submission_gameId_dayId_fkey" FOREIGN KEY ("gameId", "dayId") REFERENCES "GameDay" ("gameId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Submission_gameId_gamePlayerId_fkey" FOREIGN KEY ("gameId", "gamePlayerId") REFERENCES "GamePlayer" ("gameId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Submission" ("id", "gameId", "dayId", "gamePlayerId", "createdAt", "updatedAt")
SELECT s."id", d."gameId", s."dayId", s."gamePlayerId", s."createdAt", s."updatedAt"
FROM "Submission" s
JOIN "GameDay" d ON d."id" = s."dayId";
DROP TABLE "Submission";
ALTER TABLE "new_Submission" RENAME TO "Submission";
CREATE INDEX "Submission_dayId_idx" ON "Submission"("dayId");
CREATE INDEX "Submission_gameId_idx" ON "Submission"("gameId");
CREATE UNIQUE INDEX "Submission_dayId_gamePlayerId_key" ON "Submission"("dayId", "gamePlayerId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

CREATE UNIQUE INDEX "GameDay_gameId_id_key" ON "GameDay"("gameId", "id");
CREATE UNIQUE INDEX "GamePlayer_gameId_id_key" ON "GamePlayer"("gameId", "id");
