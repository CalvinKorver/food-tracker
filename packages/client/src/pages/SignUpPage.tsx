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

export function SignUpPage() {
  const { signUpWithEmail } = useAuth();
  const location = useLocation();
  const signedIn = useSignedInRedirect();
  const [name, setName] = useState("");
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
      await signUpWithEmail({ name: name.trim(), email, password });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create your account",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pt-8">
      <div className="px-1">
        <h1 className="text-display font-semibold tracking-tight">Hungry</h1>
        <p className="mt-1 text-body text-text-soft">
          Create a free account to start tracking.
        </p>
      </div>
      <form onSubmit={onSubmit} className={`${cardClass} flex flex-col gap-4`}>
        <TextField
          label="Name"
          autoComplete="name"
          required
          pattern=".*\S.*"
          title="Enter your name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password (8 characters or more)"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? "Creating account…" : "Create account"}
        </button>
        <p className="text-caption text-text-muted">
          See what we store in the{" "}
          <a href="/privacy.html" className="underline underline-offset-[3px]">
            privacy policy
          </a>
          .
        </p>
      </form>
      <p className="px-1 text-body text-text-soft">
        Already have an account?{" "}
        <Link
          to={{ pathname: "/sign-in", search: location.search }}
          state={location.state}
          className={linkActionClass}
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
