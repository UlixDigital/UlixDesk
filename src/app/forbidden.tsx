export default function ForbiddenPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-24">
      <p className="text-sm font-medium text-slate-500">403</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">You don&apos;t have access to this page</h1>
      <p className="mt-2 text-sm text-slate-600">
        Managers can work with projects and timesheets. Invoices, quotations, rates, and team settings stay with owners
        and admins.
      </p>
    </main>
  );
}
