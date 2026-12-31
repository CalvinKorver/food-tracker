import { useQuery } from "@tanstack/react-query";
import type { AdminStatsDto } from "@food-tracker/contracts";
import { DailyCountChart } from "../components/stats/DailyCountChart";
import { ErrorBanner, PageHeader, cardClass } from "../components/ui/kit";
import { useApi } from "../config";

function PeopleCard({ accounts, active }: Pick<AdminStatsDto, "accounts" | "active">) {
  const activeItems = [
    ["24 hours", active.day],
    ["7 days", active.week],
    ["30 days", active.month],
  ] as const;
  return (
    <section className={cardClass}>
      <h2 className="text-heading font-semibold">Accounts</h2>
      <p className="mt-0.5 text-display font-semibold tracking-tight">
        {accounts.toLocaleString("en-US")}
      </p>
      <div className="mt-3 border-t border-border pt-3">
        <h3 className="text-body font-medium">Active in the last</h3>
        <dl className="mt-2 grid grid-cols-3 gap-2">
          {activeItems.map(([label, count]) => (
            <div key={label}>
              <dt className="text-caption text-text-muted">{label}</dt>
              <dd className="mt-0.5 text-heading font-semibold tabular-nums">
                {count.toLocaleString("en-US")}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-caption text-text-muted">
          Active means they logged at least one food. You’re included.
        </p>
      </div>
    </section>
  );
}

/** Superusers only: the route and the API both check. */
export function StatsPage() {
  const api = useApi();
  const stats = useQuery({
    queryKey: ["admin", "stats"],
    queryFn: () => api.getAdminStats(),
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/more" title="Stats" />
      {stats.data ? (
        <>
          <PeopleCard accounts={stats.data.accounts} active={stats.data.active} />
          <DailyCountChart
            title="New sign-ups"
            days={stats.data.signUps}
            note="Deleted accounts drop out of these numbers."
          />
          <DailyCountChart
            title="Label scans"
            days={stats.data.labelScans}
            note="Your own scans aren’t counted. Days are in UTC."
          />
        </>
      ) : stats.isError ? (
        <ErrorBanner>{stats.error.message || "Could not load stats."}</ErrorBanner>
      ) : (
        <div className="h-52 animate-pulse rounded-card bg-surface" />
      )}
    </div>
  );
}
