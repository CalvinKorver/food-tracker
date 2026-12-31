import { Prisma, type User } from "@/generated/prisma/client";
import { dateFromKey, todayKey } from "@/lib/dates";
import { prisma } from "@/lib/db";

/** Label scans one person gets per day, in their own time zone. */
export const DAILY_SCANS_PER_USER = 10;

/**
 * Label scans everyone except superusers gets per UTC day, together. Caps the
 * OpenAI bill when one person makes several accounts.
 */
export const DAILY_SCANS_TOTAL = 200;

/** Key of the shared count, which leaves out superusers. */
export const EVERYONE = "all";

type Slot = { key: string; day: Date };

export type LabelScanReservation =
  | { ok: true; slots: Slot[] }
  | { ok: false; error: string };

class LimitReached extends Error {}

/** Add one to a day's count unless it is already at the limit, atomically. */
async function takeSlot(
  tx: Prisma.TransactionClient,
  { key, day }: Slot,
  limit: number,
) {
  const changed = await tx.$executeRaw`
    INSERT INTO "label_scan_counts" AS c ("key", "day", "count")
    VALUES (${key}, ${day}::date, 1)
    ON CONFLICT ("key", "day") DO UPDATE SET "count" = c."count" + 1
    WHERE c."count" < ${limit}`;
  if (changed === 0) {
    throw new LimitReached(
      key === EVERYONE
        ? "Label scanning has hit its limit for today. You can still scan a barcode, search or add the food by hand."
        : `You've used your ${DAILY_SCANS_PER_USER} label scans for today. You can still scan a barcode, search or add the food by hand.`,
    );
  }
}

/** Count a label scan against today's limits before it is sent to OpenAI. */
export async function reserveLabelScan(
  user: Pick<User, "id" | "timezone" | "isSuperuser">,
  now = new Date(),
): Promise<LabelScanReservation> {
  if (user.isSuperuser) return { ok: true, slots: [] };

  const mine = {
    key: `user:${user.id}`,
    day: dateFromKey(todayKey(user.timezone, now)),
  };
  const everyone = { key: EVERYONE, day: dateFromKey(todayKey("UTC", now)) };

  try {
    await prisma.$transaction(async (tx) => {
      await takeSlot(tx, mine, DAILY_SCANS_PER_USER);
      await takeSlot(tx, everyone, DAILY_SCANS_TOTAL);
    });
  } catch (err) {
    if (err instanceof LimitReached) return { ok: false, error: err.message };
    throw err;
  }
  return { ok: true, slots: [mine, everyone] };
}

/** Give a scan back when OpenAI never processed it. */
export async function releaseLabelScan({ slots }: { slots: Slot[] }) {
  for (const { key, day } of slots) {
    await prisma.labelScanCount.updateMany({
      where: { key, day, count: { gt: 0 } },
      data: { count: { decrement: 1 } },
    });
  }
}
