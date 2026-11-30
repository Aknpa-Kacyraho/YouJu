export default function AdminSecurityLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto min-h-screen w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10"
    >
      <header className="mb-8" aria-hidden="true">
        <div className="h-3 w-52 max-w-full rounded bg-surface-raised" />
        <div className="mt-3 h-9 w-64 max-w-full rounded bg-surface-raised" />
        <div className="mt-3 h-4 w-full rounded bg-surface-raised" />
        <div className="mt-2 h-4 w-5/6 rounded bg-surface-raised" />
        <div className="mt-3 h-4 w-48 max-w-full rounded bg-surface-raised" />
      </header>

      <section
        aria-hidden="true"
        className="rounded-2xl border border-line bg-surface p-6 sm:p-8"
      >
        <div className="h-5 w-24 rounded bg-surface-raised" />
        <div className="mt-3 h-4 w-full rounded bg-surface-raised" />
        <div className="mt-2 h-4 w-3/4 rounded bg-surface-raised" />
        <div className="mt-6 max-w-md space-y-4">
          <div className="h-16 rounded-xl bg-surface-raised" />
          <div className="h-11 rounded-xl bg-brand/20" />
        </div>
      </section>

      <p role="status" className="sr-only">
        正在加载管理员安全…
      </p>
    </main>
  );
}
