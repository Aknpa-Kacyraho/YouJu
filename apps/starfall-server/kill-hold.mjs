import { GameStore } from "./game-store.mjs";

const file = process.argv[2];
const mode = process.argv[3] ?? "committed";
const store = new GameStore({ file });
store.ensurePlayer({
  userId: "user-kill",
  playerId: "player-kill",
  displayName: "Kill 测试",
});

if (mode === "committed") {
  store.applyGameAction({
    userId: "user-kill",
    operationId: "kill-op-1",
    actionType: "click.batch",
    requestHash: "kill-hash-1",
    action: { type: "click.batch", count: 1 },
  });
} else {
  const player = store.getPlayer("user-kill");
  const tampered = { ...player.state, gold: 999_999 };
  store.db.exec("BEGIN IMMEDIATE;");
  store.db
    .prepare("UPDATE players SET save_json=? WHERE user_id=?")
    .run(JSON.stringify(tampered), "user-kill");
}

console.log("READY");
setInterval(() => {}, 1000);
