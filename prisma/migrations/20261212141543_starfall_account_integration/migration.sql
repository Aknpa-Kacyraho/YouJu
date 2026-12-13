-- CreateTable
CREATE TABLE "integration_authorization_codes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code_hash" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "code_challenge" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "consumed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "integration_authorization_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_authorization_codes_code_hash_key" ON "integration_authorization_codes"("code_hash");

-- CreateIndex
CREATE INDEX "integration_authorization_codes_user_id_created_at_idx" ON "integration_authorization_codes"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "integration_authorization_codes_expires_at_idx" ON "integration_authorization_codes"("expires_at");
