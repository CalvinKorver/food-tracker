import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { useApi } from "../config";
import {
  ErrorBanner,
  TextField,
  buttonClass,
  cardClass,
  linkActionClass,
} from "../components/ui/kit";

export function ForgotPasswordPage() {
  const api = useApi();
  const [email, setEmail] = useState("");
  const request = useMutation({
    mutationFn: () => api.requestPasswordReset({ email }),
    meta: { inlineError: true },
  });

  return (
    <div className="flex flex-col gap-6 pt-8">
      <div className="px-1">
        <h1 className="text-display font-semibold tracking-tight">
          Reset password
        </h1>
        <p className="mt-1 text-body text-text-soft">
          We’ll email you a link to choose a new one.
        </p>
      </div>
      {request.isSuccess ? (
        <p role="status" className={`${cardClass} text-body`}>
          If {email} has an account, a link is on its way. It works for an hour.
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            request.mutate();
          }}
          className={`${cardClass} flex flex-col gap-4`}
        >
          <TextField
            label="Email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {request.error ? (
            <ErrorBanner>{request.error.message}</ErrorBanner>
          ) : null}
          <button
            type="submit"
            disabled={request.isPending}
            className={buttonClass()}
          >
            {request.isPending ? "Sending…" : "Email me a link"}
          </button>
        </form>
      )}
      <Link to="/sign-in" className={`${linkActionClass} self-start px-1`}>
        Back to sign in
      </Link>
    </div>
  );
}
