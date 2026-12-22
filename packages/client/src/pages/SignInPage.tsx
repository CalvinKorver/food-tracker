import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import {
  ErrorBanner,
  TextField,
  buttonClass,
  cardClass,
} from "../components/ui/kit";

export function SignInPage() {
  const { user, loading, signInWithEmail } = useAuth();
  const location = useLocation();
  const nextParam = new URLSearchParams(location.search).get("next");
  const stateFrom = (location.state as { from?: string } | null)?.from;
  const from =
    nextParam && nextParam.startsWith("/")
      ? nextParam
      : stateFrom && stateFrom.startsWith("/")
        ? stateFrom
        : "/diary/today";
  const isServerConsentRoute =
    from === "/consent" || from.startsWith("/consent?");

  const [email, setEmail] = useState("calvin@foodtracker.local");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!loading && user && isServerConsentRoute) {
      window.location.assign(from);
    }
  }, [from, isServerConsentRoute, loading, user]);

  if (loading) {
    return <p className="pt-8 text-body text-text-muted">Loading…</p>;
  }
  if (user) {
    if (isServerConsentRoute) {
      return <p className="pt-8 text-body text-text-muted">Redirecting…</p>;
    }
    return <Navigate to={from} replace />;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pt-8">
      <div className="px-1">
        <h1 className="text-display font-semibold tracking-tight">Hungry</h1>
        <p className="mt-1 text-body text-text-soft">Sign in to continue.</p>
      </div>
      <form onSubmit={onSubmit} className={`${cardClass} flex flex-col gap-4`}>
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
