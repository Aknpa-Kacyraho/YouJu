#!/usr/bin/env node
/**
 * 迁移预检：只读，不修改任何文件。
 *
 * 输出账号数、账号云存档命中/缺失、同步码账户数、重复 playerId、
 * 解析失败数，以及 CLOUD_SECRET 是否可用。
 *
 * 存在无法解释的缺失时退出码 1，禁止正式迁移。
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { deriveCloudKey } from "./auth.mjs";
import { hashSyncKey } from "./cloud-save.mjs";

export function collectPreflight({ dataDir, env = process.env }) {
  const authFile = join(dataDir, "auth.json");
  const cloudFile = join(dataDir, "cloud-saves.json");
  const secretFile = join(dataDir, "cloud.secret");
  const errors = [];
  const report = {
    authFile: existsSync(authFile),
    cloudFile: existsSync(cloudFile),
    secretPresent: false,
    accounts: 0,
    accountCloudFound: 0,
    accountCloudMissing: 0,
    syncCodeAccounts: 0,
    duplicatePlayerIds: [],
    invalidAccounts: [],
    cloudParseError: null,
    errors,
  };

  const fromEnv = env.STARFALL_CLOUD_SECRET?.trim();
  let secret = "";
  if (fromEnv && fromEnv.length >= 32) {
    secret = fromEnv;
    report.secretPresent = true;
  } else if (existsSync(secretFile)) {
    try {
      const value = readFileSync(secretFile, "utf8").trim();
      if (value.length >= 32) {
        secret = value;
        report.secretPresent = true;
      }
    } catch {
      // 下面统一报错
    }
  }
  if (!report.secretPresent) {
    errors.push("CLOUD_SECRET_MISSING");
  }

  if (!report.authFile) {
    errors.push("AUTH_FILE_MISSING");
    return report;
  }

  let auth;
  try {
    auth = JSON.parse(readFileSync(authFile, "utf8"));
  } catch {
    errors.push("AUTH_FILE_CORRUPT");
    return report;
  }
  const accounts =
    auth && typeof auth === "object" && auth.accounts && typeof auth.accounts === "object"
      ? auth.accounts
      : {};
  report.accounts = Object.keys(accounts).length;

  let cloudAccounts = {};
  if (report.cloudFile) {
    try {
      const cloud = JSON.parse(readFileSync(cloudFile, "utf8"));
      cloudAccounts =
        cloud && typeof cloud === "object" && cloud.accounts && typeof cloud.accounts === "object"
          ? cloud.accounts
          : {};
    } catch {
      report.cloudParseError = "CLOUD_FILE_CORRUPT";
      errors.push("CLOUD_FILE_CORRUPT");
    }
  }

  const matchedHashes = new Set();
  const seenPlayerIds = new Set();
  for (const [userId, account] of Object.entries(accounts)) {
    if (!account || typeof account !== "object" || typeof account.playerId !== "string") {
      report.invalidAccounts.push(userId);
      continue;
    }
    if (seenPlayerIds.has(account.playerId)) {
      report.duplicatePlayerIds.push(account.playerId);
    }
    seenPlayerIds.add(account.playerId);
    if (!secret) continue;
    const hash = hashSyncKey(deriveCloudKey(secret, userId));
    if (cloudAccounts[hash]?.save) {
      report.accountCloudFound += 1;
      matchedHashes.add(hash);
    } else {
      report.accountCloudMissing += 1;
    }
  }

  report.syncCodeAccounts = Object.keys(cloudAccounts).filter(
    (hash) => !matchedHashes.has(hash),
  ).length;

  if (report.duplicatePlayerIds.length > 0) {
    errors.push("DUPLICATE_PLAYER_IDS");
  }
  if (report.invalidAccounts.length > 0) {
    errors.push("INVALID_ACCOUNTS");
  }
  if (report.cloudParseError) {
    errors.push("CLOUD_FILE_CORRUPT");
  }

  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dataDir = process.env.STARFALL_DATA_DIR ?? join(process.cwd(), "data");
  const report = collectPreflight({ dataDir, env: process.env });
  console.log(JSON.stringify({ ok: report.errors.length === 0, dataDir, ...report }, null, 2));
  process.exit(report.errors.length === 0 ? 0 : 1);
}
