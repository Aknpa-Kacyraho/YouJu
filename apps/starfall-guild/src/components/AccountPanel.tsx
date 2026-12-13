import { useEffect, useState } from "react";

import {
  fetchAccount,
  loginWithYouju,
  logoutAccount,
  readAccountNotice,
  type AccountInfo,
} from "../game/account";

export function AccountPanel({
  notify,
}: {
  notify: (message: string) => void;
}) {
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    const notice = readAccountNotice();
    if (notice?.kind === "linked") {
      setMessage("游局账号已连接，进度会自动保存到服务器");
      notify("游局账号已连接");
    } else if (notice?.kind === "error") {
      setError("账号连接失败，请重新登录");
    }

    fetchAccount().then((info) => {
      if (cancelled) return;
      setAccount(info);
    });
    return () => {
      cancelled = true;
    };
    // 只在打开存档面板时检查一次账号状态。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleLogin() {
    setError("");
    loginWithYouju();
  }

  async function handleLogout() {
    if (
      !window.confirm(
        "退出游局账号登录？服务器存档会保留，本机回到游客模式。",
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    const ok = await logoutAccount();
    if (!ok) {
      setBusy(false);
      setError("退出失败，请稍后重试");
      return;
    }
    notify("已退出游局账号，本机已回到游客模式");
    window.location.reload();
  }

  return (
    <section className="mt-3 rounded-2xl border border-sky-300/20 bg-sky-300/[0.04] p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] tracking-widest text-sky-200/70">
            游局账号 · 服务器存档
          </p>
          <p className="mt-1 text-[9px] leading-4 text-parchment/35">
            登录后进度自动保存到服务器；本机不再保存可写主存档。
          </p>
        </div>
        {account?.loggedIn && (
          <span className="shrink-0 rounded-full border border-sky-300/25 px-2 py-1 text-[9px] text-sky-100/70">
            已连接
          </span>
        )}
      </div>

      {account === null && (
        <p className="mt-3 text-[10px] text-parchment/40">正在检查账号状态…</p>
      )}

      {account && !account.loggedIn && (
        <div className="mt-3">
          {account.configured === false ? (
            <p className="rounded-lg border border-parchment/10 bg-ink/40 px-2 py-2 text-[9px] leading-4 text-parchment/35">
              游局账号登录尚未开放；本机游客存档仍可正常游玩。
            </p>
          ) : (
            <button
              type="button"
              onClick={handleLogin}
              className="min-h-10 w-full rounded-xl border border-sky-300/30 bg-sky-300/10 text-xs text-sky-100 transition hover:bg-sky-300/15"
            >
              用游局账号登录 →
            </button>
          )}
          {account.configured !== false && (
            <p className="mt-2 text-[9px] leading-4 text-parchment/30">
              登录后自动保存；游客进度只能留在本机，也不进入排行榜。
            </p>
          )}
        </div>
      )}

      {account?.loggedIn && (
        <div className="mt-3">
          <div className="flex items-center justify-between gap-3 text-[11px]">
            <span className="text-parchment/70">
              {account.displayName ?? "团长"}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              disabled={busy}
              className="min-h-8 rounded-lg px-2 text-[10px] text-parchment/40 hover:text-parchment/70 disabled:opacity-40"
            >
              退出登录
            </button>
          </div>
          <p className="mt-2 rounded-xl border border-gold/10 bg-ink/40 px-3 py-2 text-[10px] leading-5 text-parchment/50">
            每次操作成功后立即保存到服务器，不再需要手动上传。换设备登录同一账号即可继续。
          </p>
        </div>
      )}

      {message && (
        <p className="mt-2 rounded-lg bg-moss/10 px-2 py-1.5 text-[9px] leading-4 text-moss">
          {message}
        </p>
      )}
      {error && (
        <p className="mt-2 rounded-lg bg-red-400/10 px-2 py-1.5 text-[9px] leading-4 text-red-300/80">
          {error}
        </p>
      )}
    </section>
  );
}
