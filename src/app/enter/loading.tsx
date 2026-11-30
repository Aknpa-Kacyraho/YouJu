export default function EnterLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto grid min-h-screen w-full max-w-6xl place-items-center px-5 py-10"
    >
      <div className="grid w-full gap-10 lg:grid-cols-[1fr_420px] lg:items-center">
        <section aria-hidden="true">
          <div className="h-3 w-32 max-w-full rounded bg-surface-raised" />
          <div className="mt-4 h-10 w-64 max-w-full rounded bg-surface-raised" />
          <div className="mt-2 h-10 w-48 max-w-full rounded bg-surface-raised" />
          <div className="mt-5 h-4 w-full max-w-md rounded bg-surface-raised" />
          <div className="mt-2 h-4 w-3/4 max-w-md rounded bg-surface-raised" />
        </section>

        <div className="w-full rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <div aria-hidden="true">
            <div className="h-10 rounded-xl bg-surface-raised" />
            <div className="mt-6 space-y-4">
              <div className="h-16 rounded-xl bg-surface-raised" />
              <div className="h-11 rounded-xl bg-surface-raised" />
              <div className="h-11 rounded-xl bg-surface-raised" />
              <div className="h-11 rounded-xl bg-brand/20" />
            </div>
          </div>
          <p role="status" className="mt-5 text-center text-[15px] text-ink-muted">
            正在加载入口…
          </p>
        </div>
      </div>
    </main>
  );
}
