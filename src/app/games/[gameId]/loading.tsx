export default function GameLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8"
    >
      <header aria-hidden="true" className="border-b border-line pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-3 w-20 rounded bg-surface-raised" />
          <div className="h-8 w-24 rounded-full bg-surface-raised" />
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="h-3 w-36 rounded bg-surface-raised" />
            <div className="mt-2 h-9 w-48 max-w-full rounded bg-surface-raised" />
            <div className="mt-2 h-4 w-72 max-w-full rounded bg-surface-raised" />
          </div>
          <div className="h-11 w-20 rounded-full bg-surface-raised" />
        </div>
      </header>

      <div
        aria-hidden="true"
        className="mt-6 grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]"
      >
        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="h-7 w-32 rounded bg-surface-raised" />
              <div className="h-6 w-16 rounded-full bg-brand/15" />
            </div>
            <div className="mt-2 h-4 w-full rounded bg-surface-raised" />
            <div className="mt-5 grid grid-cols-3 gap-3">
              <div className="h-24 rounded-2xl bg-surface-raised" />
              <div className="h-24 rounded-2xl bg-surface-raised" />
              <div className="h-24 rounded-2xl bg-surface-raised" />
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="h-7 w-28 rounded bg-surface-raised" />
              <div className="h-3 w-16 rounded bg-surface-raised" />
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <div className="h-16 rounded-xl bg-surface-raised" />
              <div className="h-16 rounded-xl bg-surface-raised" />
              <div className="h-16 rounded-xl bg-surface-raised" />
              <div className="h-16 rounded-xl bg-surface-raised" />
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="h-7 w-24 rounded bg-surface-raised" />
            <div className="mt-3 h-20 rounded-xl bg-surface-raised" />
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="h-7 w-16 rounded bg-surface-raised" />
            <div className="mt-3 space-y-2">
              <div className="h-4 w-full rounded bg-surface-raised" />
              <div className="h-4 w-5/6 rounded bg-surface-raised" />
              <div className="h-4 w-3/4 rounded bg-surface-raised" />
            </div>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="h-7 w-24 rounded bg-surface-raised" />
            <div className="mt-3 space-y-2">
              <div className="h-8 rounded bg-surface-raised" />
              <div className="h-8 rounded bg-surface-raised" />
              <div className="h-8 rounded bg-surface-raised" />
            </div>
          </section>
        </aside>
      </div>

      <p role="status" className="sr-only">
        正在加载对局…
      </p>
    </main>
  );
}
