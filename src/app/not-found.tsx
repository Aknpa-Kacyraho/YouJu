import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-md text-center">
        <p className="text-sm tracking-[0.3em] text-brand">404</p>
        <h1 className="mt-4 font-display text-3xl text-ink">这张桌子不存在</h1>
        <p className="mt-3 text-sm leading-6 text-ink-muted">
          地址可能写错了，或者房间已经关闭。
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex rounded-full border border-brand/30 bg-brand/10 px-5 py-2.5 text-sm text-brand transition-colors hover:bg-brand/15"
        >
          回到大厅
        </Link>
      </div>
    </main>
  );
}
