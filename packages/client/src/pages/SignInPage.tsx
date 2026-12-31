import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { useSignedInRedirect } from "../auth/useSignedInRedirect";
import {
  ErrorBanner,
  TextField,
  buttonClass,
  cardClass,
  linkActionClass,
} from "../components/ui/kit";

export function SignInPage() {
  const { signInWithEmail, authMode } = useAuth();
  const location = useLocation();
  const signedIn = useSignedInRedirect();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (signedIn) return signedIn;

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
        <Link to="/forgot-password" className={`${linkActionClass} self-start`}>
          Forgot password?
        </Link>
      </form>
      {authMode === "cookie" ? (
        <p className="px-1 text-body text-text-soft">
          New to Hungry?{" "}
          <Link
            to={{ pathname: "/sign-up", search: location.search }}
            state={location.state}
            className={linkActionClass}
          >
            Create an account
          </Link>
        </p>
      ) : null}
    </div>
  );
}
