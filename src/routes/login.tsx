import { createFileRoute, Link } from "@tanstack/react-router";
import { GROK_PROVIDERS, authEnabled, signIn } from "@/lib/auth/client";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-5 text-fg">
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6">
        <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">Dogelon Rocket Rally</p>
        <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Optional. Racing is open to guests — sign in to pin your name on the results board.
        </p>
        <div className="mt-6 space-y-2">
          {authEnabled ? (
            GROK_PROVIDERS.map((p) => (
              <button
                key={p.providerId}
                type="button"
                onClick={() => signIn(p.providerId, { callbackURL: "/" })}
                className="w-full rounded-md border border-line-strong bg-elevated px-4 py-2.5 text-sm font-medium text-fg hover:bg-fg hover:text-accent-fg"
              >
                Continue with {p.label}
              </button>
            ))
          ) : (
            <p className="text-sm text-muted">Sign-in is disabled.</p>
          )}
        </div>
        <Link to="/" className="mt-5 inline-block text-sm text-muted underline-offset-4 hover:text-fg hover:underline">
          Back to the rally
        </Link>
      </div>
    </main>
  );
}
