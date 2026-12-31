import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/admin/stats/route";
import { GET as getMe } from "@/app/api/v1/me/route";
import { getAdminStats, STATS_DAYS } from "@/lib/admin-stats";
import { reserveLabelScan } from "@/lib/label-scan-limit";
import {
  apiRequest,
  createTestAccessToken,
  createTestUser,
  prisma,
  resetTestDb,
} from "../helpers/db";

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    auth: {
      ...actual.auth,
      api: {
        ...actual.auth.api,
        getSession: vi.fn().mockResolvedValue(null),
      },
    },
  };
});

const NOW = new Date("2027-01-15T20:00:00Z");
const TZ = "America/Los_Angeles";

async function userCreatedAt(iso: string) {
  const user = await createTestUser();
  return prisma.user.update({
    where: { id: user.id },
    data: { createdAt: new Date(iso) },
  });
}

async function logFood(userId: string, iso: string) {
  const food = await prisma.food.create({
    data: { userId, source: "custom", name: "Soup", servingQty: 1, servingUnit: "bowl" },
  });
  await prisma.foodEntry.create({
    data: {
      userId,
      foodId: food.id,
      loggedOn: new Date("2027-01-01"),
      meal: "lunch",
      servings: 1,
      quantityValue: 1,
      quantityUnit: "serving",
      foodNameSnapshot: "Soup",
      caloriesSnapshot: 1,
      proteinGSnapshot: 0,
      carbsGSnapshot: 0,
      fatGSnapshot: 0,
      fiberGSnapshot: 0,
      sugarGSnapshot: 0,
      sodiumMgSnapshot: 0,
      createdAt: new Date(iso),
    },
  });
}

describe("admin stats", () => {
  beforeEach(resetTestDb);

  it("answers superusers only", async () => {
    const call = async (token?: string) =>
      GET(apiRequest("/api/v1/admin/stats", { token }));
    const user = await createTestUser();
    const owner = await createTestUser({ isSuperuser: true });
    const userToken = await createTestAccessToken(user.id);
    const ownerToken = await createTestAccessToken(owner.id);

    expect((await call()).status).toBe(401);
    const refused = await call(userToken);
    expect(refused.status).toBe(404);
    expect(await refused.json()).not.toHaveProperty("data");

    const allowed = await call(ownerToken);
    expect(allowed.status).toBe(200);
    expect((await allowed.json()).data.accounts).toBe(2);

    const me = async (token: string) =>
      (await (await getMe(apiRequest("/api/v1/me", { token }))).json()).data;
    expect((await me(userToken)).isSuperuser).toBe(false);
    expect((await me(ownerToken)).isSuperuser).toBe(true);
  });

  it("counts sign-ups by day in the viewer's time zone", async () => {
    await userCreatedAt("2027-01-15T07:59:00Z"); // Jan 14, 11:59 PM
    await userCreatedAt("2027-01-15T08:00:00Z"); // Jan 15, midnight
    await userCreatedAt("2027-01-15T19:00:00Z");
    await userCreatedAt("2026-12-17T08:00:00Z"); // first day shown
    await userCreatedAt("2026-12-17T07:59:00Z"); // just before it

    const { accounts, signUps } = await getAdminStats(TZ, NOW);
    expect(accounts).toBe(5);
    expect(signUps).toHaveLength(STATS_DAYS);
    expect(signUps.filter((d) => d.count > 0)).toEqual([
      { dateKey: "2026-12-17", count: 1 },
      { dateKey: "2027-01-14", count: 1 },
      { dateKey: "2027-01-15", count: 2 },
    ]);
    expect(signUps[0]!.dateKey).toBe("2026-12-17");
  });

  it("counts each active person once, by when they logged", async () => {
    const [a, b, c, d] = await Promise.all(
      Array.from({ length: 4 }, () => createTestUser()),
    );
    await logFood(a!.id, "2027-01-15T19:00:00Z");
    await logFood(a!.id, "2027-01-15T18:00:00Z");
    await logFood(b!.id, "2027-01-10T18:00:00Z");
    await logFood(c!.id, "2026-12-20T18:00:00Z");
    await logFood(d!.id, "2026-11-01T18:00:00Z");
    expect((await getAdminStats(TZ, NOW)).active).toEqual({
      day: 1,
      week: 2,
      month: 3,
    });
  });

  it("counts everyone's label scans once, without superusers", async () => {
    const [a, b] = [await createTestUser(), await createTestUser()];
    const owner = await createTestUser({ isSuperuser: true });
    await reserveLabelScan(a, NOW);
    await reserveLabelScan(a, NOW);
    await reserveLabelScan(b, NOW);
    await reserveLabelScan(owner, NOW);

    const { labelScans } = await getAdminStats(TZ, NOW);
    expect(labelScans).toHaveLength(STATS_DAYS);
    expect(labelScans.at(-1)).toEqual({ dateKey: "2027-01-15", count: 3 });
    expect(labelScans.reduce((sum, day) => sum + day.count, 0)).toBe(3);
  });
});
