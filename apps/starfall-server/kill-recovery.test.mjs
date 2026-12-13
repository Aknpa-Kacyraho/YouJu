import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { GameStore } from "./game-store.mjs";

const dir = join(tmpdir(), `starfall-kill-${randomUUID()}`);
const file = join(dir, "kill.db");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function runChild(mode) {
  const child = spawn(process.execPath, ["kill-hold.mjs", file, mode], {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "inherit"],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("child start timeout")), 10_000);
    child.stdout.on("data", (chunk) => {
      if (String(chunk).includes("READY")) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`child exited early ${code}`));
    });
  });
}

function killTree(child) {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGKILL");
  }
}

function openAfterKill() {
  for (let i = 0; i < 20; i += 1) {
    try {
      return new GameStore({ file });
    } catch {
      // 等子进程释放文件锁。
    }
    spawnSync(process.execPath, ["-e", "setTimeout(()=>{},50)"]);
  }
  throw new Error("could not reopen database after kill");
}

// 1. 已提交事务：kill 后数据应保留。
const committedChild = await runChild("committed");
killTree(committedChild);
await new Promise((resolve) => setTimeout(resolve, 800));
const first = openAfterKill();
const player = first.getPlayer("user-kill");
assert(player, "player missing after committed kill");
assert(player.revision === 2, "committed revision should survive");
const check1 = first.db.prepare("PRAGMA integrity_check").get();
const fk1 = first.db.prepare("PRAGMA foreign_key_check").all();
assert(Object.values(check1)[0] === "ok", "integrity after committed kill");
assert(fk1.length === 0, "foreign keys after committed kill");
first.close();

// 2. 未提交事务：kill 后应回滚，不能出现部分写入。
const txChild = await runChild("transaction");
killTree(txChild);
await new Promise((resolve) => setTimeout(resolve, 800));
const second = openAfterKill();
const after = second.getPlayer("user-kill");
assert(after.state.gold !== 999_999, "uncommitted transaction should roll back");
const check2 = second.db.prepare("PRAGMA integrity_check").get();
assert(Object.values(check2)[0] === "ok", "integrity after uncommitted kill");
second.close();

try {
  rmSync(dir, { recursive: true, force: true });
} catch {
  // Windows 文件锁；临时目录交给系统清理。
}
console.log("sqlite kill recovery tests passed");
