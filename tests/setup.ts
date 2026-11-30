import "dotenv/config";

process.env["DATABASE_URL"] = "file:./data/test.db";
process.env["APP_URL"] ??= "http://localhost:3000";
process.env["BETTER_AUTH_SECRET"] ??=
  "test-only-secret-please-do-not-use-in-production-32";
process.env["ENABLE_ENGINE_FIXTURE"] = "true";
process.env["ENABLE_PERSISTENT_FIXTURE"] = "true";
