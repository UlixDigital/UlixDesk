export default function OnboardingForbidden() {
  return (
    <div className="mx-auto max-w-lg px-6 py-24">
      <p className="text-sm font-medium text-slate-500">403</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">You don&apos;t have access to this page</h1>
      <p className="mt-2 text-sm text-slate-600">
        Client Onboarding is for owners, admins, and managers.
      </p>
    </div>
  );
}
