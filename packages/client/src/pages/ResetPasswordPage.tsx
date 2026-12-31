import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ApiError } from "../api";
import { useApi } from "../config";
import {
  ErrorBanner,
  TextField,
  buttonClass,
  cardClass,
  linkActionClass,
} from "../components/ui/kit";

/** Opened from the password reset email. */
export function ResetPasswordPage() {
  const api = useApi();
  const token = useSearchParams()[0].get("token") ?? "";
  const [password, setPassword] = useState("");
  const reset = useMutation({
    mutationFn: () => api.resetPassword({ token, newPassword: password }),
    meta: { inlineError: true },
  });

  const expired =
    !token || (reset.error instanceof ApiError && reset.error.status === 400);

  return (
    <div className="flex flex-col gap-6 pt-8">
      <div className="px-1">
        <h1 className="text-display font-semibold tracking-tight">
          New password
        </h1>
        <p className="mt-1 text-body text-text-soft">
          Saving it signs you out everywhere else.
        </p>
      </div>
      {reset.isSuccess ? (
        <div className={`${cardClass} flex flex-col gap-4`}>
          <p role="status" className="text-body">
            Your password is changed.
          </p>
          <Link to="/sign-in" className={buttonClass()}>
            Sign in
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
          className={`${cardClass} flex flex-col gap-4`}
        >
          <TextField
            label="New password (8 characters or more)"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {expired ? (
            <ErrorBanner>
              This link has expired or was already used.{" "}
              <Link to="/forgot-password" className={linkActionClass}>
                Get a new one
              </Link>
            </ErrorBanner>
          ) : reset.error ? (
            <ErrorBanner>{reset.error.message}</ErrorBanner>
          ) : null}
          <button
            type="submit"
            disabled={!token || reset.isPending}
            className={buttonClass()}
          >
            {reset.isPending ? "Saving…" : "Save password"}
          </button>
        </form>
      )}
    </div>
  );
}
