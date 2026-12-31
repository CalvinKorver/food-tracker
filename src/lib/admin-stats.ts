import type { AdminStatsDto, DayCountDto } from "@food-tracker/contracts";
import { dateFromKey, shiftDiaryDate, todayKey } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { EVERYONE } from "@/lib/label-scan-limit";

/** Days in each chart, including today. */
export const STATS_DAYS = 30;

/** One entry per day from `startKey`, with 0 for days that have no row. */
function fillDays(startKey: string, rows: DayCountDto[]): DayCountDto[] {
  const counts = new Map(rows.map((row) => [row.dateKey, row.count]));
  return Array.from({ length: STATS_DAYS }, (_, i) => {
    const dateKey = shiftDiaryDate(startKey, i);
    return { dateKey, count: counts.get(dateKey) ?? 0 };
  });
}

/** Totals across every account. Callers must check for a superuser first. */
export async function getAdminStats(
  timeZone: string,
  now = new Date(),
): Promise<AdminStatsDto> {
  const signUpStart = shiftDiaryDate(todayKey(timeZone, now), 1 - STATS_DAYS);
  // Shared scan counts are kept per UTC day.
  const scanStart = shiftDiaryDate(todayKey("UTC", now), 1 - STATS_DAYS);
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  const [accounts, signUps, [active], scans] = await Promise.all([
    prisma.user.count(),
    prisma.$queryRaw<DayCountDto[]>`
      SELECT to_char("created_at" AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS "dateKey",
             count(*)::int AS "count"
      FROM "users"
      WHERE "created_at" >= (${signUpStart}::timestamp AT TIME ZONE ${timeZone})
      GROUP BY 1`,
    prisma.$queryRaw<[AdminStatsDto["active"]]>`
      SELECT count(DISTINCT "user_id") FILTER (WHERE "created_at" > ${daysAgo(1)})::int AS "day",
             count(DISTINCT "user_id") FILTER (WHERE "created_at" > ${daysAgo(7)})::int AS "week",
             count(DISTINCT "user_id")::int AS "month"
      FROM "food_entries"
      WHERE "created_at" > ${daysAgo(30)}`,
    prisma.labelScanCount.findMany({
      where: { key: EVERYONE, day: { gte: dateFromKey(scanStart) } },
    }),
  ]);

  return {
    accounts,
    active,
    signUps: fillDays(signUpStart, signUps),
    labelScans: fillDays(
      scanStart,
      scans.map(({ day, count }) => ({
        dateKey: day.toISOString().slice(0, 10),
        count,
      })),
    ),
  };
}
