export default function RoomsLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto min-h-screen w-full max-w-6xl px-5 py-8 sm:px-8 sm:py-10"
    >
      <header className="mb-8" aria-hidden="true">
        <div className="h-3 w-32 rounded bg-surface-raised" />
        <div className="mt-3 h-10 w-48 max-w-full rounded bg-surface-raised" />
        <div className="mt-3 h-4 w-80 max-w-full rounded bg-surface-raised" />
      </header>

      <div className="space-y-6" aria-hidden="true">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-4">
          <div>
            <div className="h-3 w-20 rounded bg-surface-raised" />
            <div className="mt-2 h-5 w-32 max-w-full rounded bg-surface-raised" />
          </div>
          <div className="h-11 w-24 rounded-full bg-surface-raised" />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-line bg-surface p-6">
            <div className="h-3 w-16 rounded bg-surface-raised" />
            <div className="mt-3 h-7 w-32 rounded bg-surface-raised" />
            <div className="mt-2 h-4 w-full rounded bg-surface-raised" />
            <div className="mt-6 space-y-4">
              <div className="h-16 rounded-xl bg-surface-raised" />
              <div className="h-16 rounded-xl bg-surface-raised" />
              <div className="h-11 rounded-xl bg-brand/20" />
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-6">
            <div className="h-3 w-12 rounded bg-surface-raised" />
            <div className="mt-3 h-7 w-32 rounded bg-surface-raised" />
            <div className="mt-2 h-4 w-full rounded bg-surface-raised" />
            <div className="mt-6 space-y-4">
              <div className="h-16 rounded-xl bg-surface-raised" />
              <div className="h-11 rounded-xl bg-islands/20" />
            </div>
          </section>
        </div>
      </div>

      <p role="status" className="sr-only">
        正在加载房间入口…
      </p>
    </main>
  );
}
