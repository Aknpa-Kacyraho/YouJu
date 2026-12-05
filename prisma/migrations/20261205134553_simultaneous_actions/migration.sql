-- CreateTable
CREATE TABLE "GameActionSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "seat" INTEGER NOT NULL,
    "actionId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GameActionSubmission_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GameActionSubmission_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "GameActionSubmission_gameId_round_idx" ON "GameActionSubmission"("gameId", "round");

-- CreateIndex
CREATE UNIQUE INDEX "GameActionSubmission_gameId_round_seat_key" ON "GameActionSubmission"("gameId", "round", "seat");

-- CreateIndex
CREATE UNIQUE INDEX "GameActionSubmission_gameId_actionId_key" ON "GameActionSubmission"("gameId", "actionId");
