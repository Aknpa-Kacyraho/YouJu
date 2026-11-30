-- CreateTable
CREATE TABLE "GameDay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "dayNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "opensAt" DATETIME,
    "closesAt" DATETIME,
    "lockedAt" DATETIME,
    "lockedById" TEXT,
    "pausedFrom" TEXT,
    "pausedAt" DATETIME,
    "pausedById" TEXT,
    "pausedRemainingMs" INTEGER,
    "settleAttemptId" TEXT,
    "settlementSeed" TEXT,
    "previewHash" TEXT,
    "previewedAt" DATETIME,
    "settleStartedAt" DATETIME,
    "settledAt" DATETIME,
    "settledById" TEXT,
    "settledRevision" INTEGER,
    "report" JSONB,
    "settleError" TEXT,
    "interruptedAt" DATETIME,
    "rolledBackAt" DATETIME,
    "voidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GameDay_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GameDay_lockedById_fkey" FOREIGN KEY ("lockedById") REFERENCES "user" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GameDay_pausedById_fkey" FOREIGN KEY ("pausedById") REFERENCES "user" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GameDay_settledById_fkey" FOREIGN KEY ("settledById") REFERENCES "user" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "dayId" TEXT NOT NULL,
    "gamePlayerId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Submission_dayId_fkey" FOREIGN KEY ("dayId") REFERENCES "GameDay" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Submission_gamePlayerId_fkey" FOREIGN KEY ("gamePlayerId") REFERENCES "GamePlayer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SubmissionRevision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "submissionId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "requestId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "invalidatedAt" DATETIME,
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SubmissionRevision_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GameSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "dayNumber" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "settleAttemptId" TEXT NOT NULL,
    "gameRevision" INTEGER NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "state" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "outcome" JSONB,
    "deadlineAt" DATETIME,
    "phase" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GameSnapshot_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GameSnapshot_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "GameDay_settleAttemptId_key" ON "GameDay"("settleAttemptId");

-- CreateIndex
CREATE INDEX "GameDay_status_closesAt_idx" ON "GameDay"("status", "closesAt");

-- CreateIndex
CREATE UNIQUE INDEX "GameDay_gameId_dayNumber_key" ON "GameDay"("gameId", "dayNumber");

-- CreateIndex
CREATE INDEX "Submission_dayId_idx" ON "Submission"("dayId");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_dayId_gamePlayerId_key" ON "Submission"("dayId", "gamePlayerId");

-- CreateIndex
CREATE INDEX "SubmissionRevision_submissionId_revision_idx" ON "SubmissionRevision"("submissionId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionRevision_submissionId_revision_key" ON "SubmissionRevision"("submissionId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "SubmissionRevision_submissionId_requestId_key" ON "SubmissionRevision"("submissionId", "requestId");

-- CreateIndex
CREATE INDEX "GameSnapshot_gameId_createdAt_idx" ON "GameSnapshot"("gameId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GameSnapshot_gameId_settleAttemptId_key" ON "GameSnapshot"("gameId", "settleAttemptId");

-- CreateIndex
CREATE UNIQUE INDEX "GameSnapshot_gameId_dayNumber_label_key" ON "GameSnapshot"("gameId", "dayNumber", "label");

-- P3-1 partial unique indexes
-- 每个 Game 最多一个未完成、未作废的当前 Day。
CREATE UNIQUE INDEX "GameDay_active_game_key"
ON "GameDay" ("gameId")
WHERE "status" <> 'SETTLED' AND "voidedAt" IS NULL;

-- 每个逻辑 Submission 最多一个有效 revision。
CREATE UNIQUE INDEX "SubmissionRevision_active_submission_key"
ON "SubmissionRevision" ("submissionId")
WHERE "invalidatedAt" IS NULL;
