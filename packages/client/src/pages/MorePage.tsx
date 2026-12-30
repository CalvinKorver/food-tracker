import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ThemePreference } from "@food-tracker/domain";
import { useAuth } from "../auth";
import { useApi } from "../config";
import { useTheme } from "../theme/ThemeProvider";
import { AppIcon } from "../components/ui/AppIcon";
import {
  EmptyState,
  ErrorBanner,
  Icon,
  PageHeader,
  PillTabs,
  SectionHeader,
  rowCardButtonClass,
  rowCardClass,
  linkActionClass,
} from "../components/ui/kit";

const THEME_OPTIONS = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "System"],
] as const satisfies readonly (readonly [ThemePreference, string])[];

function formatAddedDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function Chevron() {
  return (
    <span className="text-text-muted">
      <Icon name="forward" size={16} />
    </span>
  );
}

export function MorePage() {
  const { user, signOut, refreshUser } = useAuth();
  const api = useApi();
  const { preference, setPreference } = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const connectionsQuery = useQuery({
    queryKey: ["me", "connections"],
    queryFn: () => api.listConnections(),
  });

  const disconnectApp = useMutation({
    mutationFn: (clientId: string) => api.revokeConnection(clientId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["me", "connections"] });
      setMessage("Disconnected app.");
    },
    onError: (err: Error) => setError(err.message),
  });

  const nag = useMutation({
    mutationFn: (enabled: boolean) => api.setCalorieNag(enabled),
    onSuccess: () => void refreshUser(),
  });

  const reset = useMutation({
    mutationFn: () =>
      api.requestPasswordReset({ email: user?.email ?? "" }),
    onSuccess: (data) => setMessage(data.message),
    onError: (err: Error) => setError(err.message),
  });

  const exportData = useMutation({
    mutationFn: () => api.exportData(),
    onSuccess: (data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "food-tracker-export.json";
      a.click();
      URL.revokeObjectURL(url);
      setMessage("Export downloaded.");
    },
    onError: (err: Error) => setError(err.message),
  });

  const destroy = useMutation({
    mutationFn: () => api.deleteAccount(),
    onSuccess: async () => {
      await signOut();
      navigate("/sign-in", { replace: true });
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={user?.displayName ? `Hi, ${user.displayName}` : "Hi"}
        subtitle={user?.email}
      />

      <section className="flex flex-col gap-2">
        <SectionHeader title="Appearance" />
        <PillTabs
          label="Appearance"
          tabs={THEME_OPTIONS}
          value={preference}
          onChange={setPreference}
        />
      </section>

      <section className="flex flex-col gap-1.5">
        <SectionHeader title="Settings" />
        <Link
          to="/more/goals"
          className={`${rowCardButtonClass} justify-between py-3`}
        >
          <span>Goals</span>
          <Chevron />
        </Link>
        <Link
          to="/more/meal-times"
          className={`${rowCardButtonClass} justify-between py-3`}
        >
          <span>Meal times</span>
          <Chevron />
        </Link>
        <button
          type="button"
          role="switch"
          aria-checked={user?.calorieNagEnabled ?? false}
          onClick={() => nag.mutate(!(user?.calorieNagEnabled ?? false))}
          className={`${rowCardButtonClass} justify-between`}
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span>Engage nag mode</span>
            <span className="text-caption text-text-muted">
              Nag you before logging over your calorie goal
            </span>
          </span>
          <span
            aria-hidden
            className="relative ml-3 h-7 w-12 shrink-0 rounded-full"
            style={{
              background: user?.calorieNagEnabled ? "var(--accent)" : "var(--border)",
            }}
          >
            <span
              className="absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition"
              style={{
                transform: user?.calorieNagEnabled
                  ? "translateX(1.25rem)"
                  : "translateX(0)",
              }}
            />
          </span>
        </button>
      </section>

      <section className="flex flex-col gap-1.5">
        <SectionHeader title="Connected Apps" />
        {connectionsQuery.isLoading ? (
          <EmptyState>Loading connected apps…</EmptyState>
        ) : connectionsQuery.isError ? (
          <div className={rowCardClass}>
            <p className="min-w-0 flex-1 text-danger">
              Couldn’t load connected apps: {connectionsQuery.error.message}
            </p>
            <button
              type="button"
              onClick={() => void connectionsQuery.refetch()}
              className={`${linkActionClass} font-medium`}
            >
              Retry
            </button>
          </div>
        ) : connectionsQuery.data?.connections.length ? (
          connectionsQuery.data.connections.map((app) => (
            <div
              key={app.clientId}
              className="flex w-full items-center overflow-hidden rounded-row border border-border bg-surface text-left text-body leading-5"
            >
              <AppIcon name={app.name} />
              <div className="min-w-0 flex-1 py-2.5 pl-3.5">
                <p className="truncate font-medium">{app.name}</p>
                <p className="truncate text-caption text-text-muted">
                  Added {formatAddedDate(app.createdAt)}
                </p>
                {app.scopes.length > 0 ? (
                  <p className="truncate text-caption text-text-muted">
                    {app.scopes.join(", ")}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label={`Disconnect ${app.name}, added ${formatAddedDate(app.createdAt)}`}
                disabled={disconnectApp.isPending}
                onClick={() => disconnectApp.mutate(app.clientId)}
                className="mx-1 flex h-11 w-11 shrink-0 items-center justify-center text-danger disabled:opacity-60"
              >
                <Icon name="trash" size={20} />
              </button>
            </div>
          ))
        ) : (
          <EmptyState>No apps currently have access to your account.</EmptyState>
        )}
      </section>

      <section className="flex flex-col gap-1.5">
        <SectionHeader title="Account" />
        <button
          type="button"
          onClick={() => exportData.mutate()}
          className={`${rowCardButtonClass} py-3`}
        >
          {exportData.isPending ? "Exporting…" : "Export data"}
        </button>
        <button
          type="button"
          disabled={!user?.email || reset.isPending}
          onClick={() => reset.mutate()}
          className={`${rowCardButtonClass} py-3`}
        >
          {reset.isPending ? "Sending…" : "Request password reset"}
        </button>
        <button
          type="button"
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true);
            await signOut();
            navigate("/sign-in", { replace: true });
          }}
          className={`${rowCardButtonClass} py-3 text-danger`}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
        <button
          type="button"
          disabled={destroy.isPending}
          onClick={() => {
            if (
              confirm(
                "Delete your account and all food data? This cannot be undone.",
              )
            ) {
              destroy.mutate();
            }
          }}
          className={`${rowCardButtonClass} py-3 text-danger`}
        >
          {destroy.isPending ? "Deleting…" : "Delete account"}
        </button>
      </section>

      {message ? <p className="text-body text-text-muted">{message}</p> : null}
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
    </div>
  );
}
