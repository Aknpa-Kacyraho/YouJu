-- Snapshot identity is (gameId, settleAttemptId); label is descriptive only.
DROP INDEX "GameSnapshot_gameId_dayNumber_label_key";

-- Support history lookup by day without enforcing uniqueness.
CREATE INDEX "GameSnapshot_gameId_dayNumber_idx" ON "GameSnapshot"("gameId", "dayNumber");
