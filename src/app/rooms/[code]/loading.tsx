export default function RoomLobbyLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8"
    >
      <header
        aria-hidden="true"
        className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5"
      >
        <div>
          <div className="h-3 w-20 rounded bg-surface-raised" />
          <div className="mt-2 h-9 w-56 max-w-full rounded bg-surface-raised" />
          <div className="mt-2 h-3 w-48 max-w-full rounded bg-surface-raised" />
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="h-8 w-24 rounded-full bg-surface-raised" />
          <div className="h-10 w-24 rounded-full bg-surface-raised" />
          <div className="h-10 w-20 rounded-full bg-surface-raised" />
        </div>
      </header>

      <div
        aria-hidden="true"
        className="mt-6 grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]"
      >
        <section className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="h-4 w-20 rounded bg-surface-raised" />
            <div className="h-3 w-16 rounded bg-surface-raised" />
          </div>
          <div className="flex-1 space-y-3 px-4 py-4">
            <div className="h-16 w-2/3 rounded-2xl bg-surface-raised" />
            <div className="ml-auto h-20 w-3/4 rounded-2xl bg-brand/15" />
            <div className="h-16 w-1/2 rounded-2xl bg-surface-raised" />
            <div className="ml-auto h-16 w-2/3 rounded-2xl bg-brand/15" />
          </div>
          <div className="flex gap-2 border-t border-line p-3">
            <div className="h-11 flex-1 rounded-xl bg-surface-raised" />
            <div className="h-11 w-16 rounded-xl bg-brand/20" />
          </div>
        </section>

        <aside className="rounded-2xl border border-line bg-surface p-4">
          <div className="h-4 w-16 rounded bg-surface-raised" />
          <div className="mt-3 space-y-2">
            <div className="h-14 rounded-xl bg-surface-raised" />
            <div className="h-14 rounded-xl bg-surface-raised" />
            <div className="h-14 rounded-xl bg-surface-raised" />
          </div>
          <div className="mt-5 h-24 rounded-xl bg-surface-raised" />
        </aside>
      </div>

      <p role="status" className="sr-only">
        正在加载房间…
      </p>
    </main>
  );
}
