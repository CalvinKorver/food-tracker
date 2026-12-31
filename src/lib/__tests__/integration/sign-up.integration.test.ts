import { beforeEach, describe, expect, it } from "vitest";
import { GET as getDiary } from "@/app/api/v1/diary/[date]/route";
import { DELETE as deleteEntry } from "@/app/api/v1/entries/[id]/route";
import { GET as getFood } from "@/app/api/v1/foods/[id]/route";
import { MealType } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { createCustomFood } from "@/lib/custom-food";
import { resolveDiaryDate } from "@/lib/dates";
import { createFoodEntry } from "@/lib/foods";
import { apiRequest, prisma, resetTestDb } from "../helpers/db";

function signUp(body: Record<string, unknown>) {
  return auth.handler(
    apiRequest("/api/auth/sign-up/email", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
      body: JSON.stringify({
        name: "Sam",
        email: "sam@example.com",
        password: "long-enough-1",
        ...body,
      }),
    }),
  );
}

const cookieFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

describe("sign-up", () => {
  beforeEach(resetTestDb);

  it("creates a signed-in account in the person's own time zone", async () => {
    const response = await signUp({ timezone: "Europe/London" });
    expect(response.status).toBe(200);
    expect(cookieFrom(response)).toContain("session_token");
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: "sam@example.com" },
    });
    expect(user).toMatchObject({
      displayName: "Sam",
      timezone: "Europe/London",
      isSuperuser: false,
    });
  });

  it("cannot create or become a superuser", async () => {
    const response = await signUp({ isSuperuser: true, is_superuser: true });
    const update = await auth.handler(
      apiRequest("/api/auth/update-user", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          cookie: cookieFrom(response),
        },
        body: JSON.stringify({ name: "Sam B", isSuperuser: true }),
      }),
    );
    expect(update.status).toBe(200);
    expect(await prisma.user.count({ where: { isSuperuser: true } })).toBe(0);
    expect(await prisma.user.findFirst()).toMatchObject({
      displayName: "Sam B",
    });
  });

  it("rejects an unknown time zone, a short password and a taken email", async () => {
    expect((await signUp({ timezone: "Mars/Base" })).status).toBe(400);
    expect((await signUp({ password: "short" })).status).toBe(400);
    expect((await signUp({})).status).toBe(200);
    expect((await signUp({ email: "SAM@example.com" })).status).toBe(422);
    expect(await prisma.user.count()).toBe(1);
  });

  it("keeps one account's diary and foods away from another", async () => {
    await signUp({});
    const sam = await prisma.user.findFirstOrThrow();
    const food = await createCustomFood(sam.id, {
      name: "Sam's soup",
      brand: null,
      servingQty: 1,
      servingUnit: "bowl",
      calories: 200,
      proteinG: 5,
      carbsG: 20,
      fatG: 5,
      fiberG: 0,
      sugarG: 0,
      sodiumMg: 0,
    });
    const today = resolveDiaryDate("today", sam.timezone)!;
    const entry = await createFoodEntry({
      userId: sam.id,
      foodId: food.id,
      loggedOn: today.date,
      meal: MealType.lunch,
      quantity: 1,
      unitMode: "serving",
    });

    const cookie = cookieFrom(await signUp({ email: "alex@example.com" }));
    const request = (path: string, method = "GET") =>
      apiRequest(path, { method, headers: { cookie } });

    const diary = await getDiary(request("/api/v1/diary/today"), {
      params: Promise.resolve({ date: "today" }),
    });
    expect(diary.status).toBe(200);
    expect(JSON.stringify(await diary.json())).not.toContain("Sam's soup");

    const id = { params: Promise.resolve({ id: food.id }) };
    expect((await getFood(request(`/api/v1/foods/${food.id}`), id)).status).toBe(404);
    const removed = await deleteEntry(
      request(`/api/v1/entries/${entry.id}`, "DELETE"),
      { params: Promise.resolve({ id: entry.id }) },
    );
    expect(removed.status).toBe(404);
    expect(await prisma.foodEntry.count()).toBe(1);
  });
});
