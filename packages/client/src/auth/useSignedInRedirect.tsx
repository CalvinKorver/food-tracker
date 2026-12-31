import { useEffect, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthProvider";

/**
 * What the sign-in and sign-up pages show instead of their form: a loading line,
 * or a redirect to where the person was headed once they are signed in.
 */
export function useSignedInRedirect(): ReactNode {
  const { user, loading } = useAuth();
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

  useEffect(() => {
    if (!loading && user && isServerConsentRoute) {
      window.location.assign(from);
    }
  }, [from, isServerConsentRoute, loading, user]);

  if (loading) {
    return <p className="pt-8 text-body text-text-muted">Loading…</p>;
  }
  if (!user) return null;
  if (isServerConsentRoute) {
    return <p className="pt-8 text-body text-text-muted">Redirecting…</p>;
  }
  return <Navigate to={from} replace />;
}
