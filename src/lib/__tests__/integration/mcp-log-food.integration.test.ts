import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCustomFood } from "@/lib/custom-food";
import { toggleFavorite } from "@/lib/foods";
import { parseLogFoodItemInput, type LogFoodItemInput } from "@/lib/mcp/log-food-item";
import { logFood } from "@/lib/mcp/log-food";
import { openFoodFactsAdapter, searchOffProducts } from "@/lib/sources/open-food-facts";
import { fetchFdcFood, searchFdcFoods } from "@/lib/sources/usda-fdc";
import { createTestUser, prisma, resetTestDb } from "../helpers/db";

vi.mock("@/lib/sources/usda-fdc", () => ({
  searchFdcFoods: vi.fn(),
  fetchFdcFood: vi.fn(),
}));
vi.mock("@/lib/sources/open-food-facts", () => ({
  searchOffProducts: vi.fn(),
  openFoodFactsAdapter: { getByBarcode: vi.fn() },
}));

const usdaHit = (fdcId: string, displayName: string) => ({
  fdcId,
  name: displayName,
  displayName,
  brand: null,
  dataType: "SR Legacy",
  caloriesPer100g: 155,
  variants: [],
});
const usdaEgg = {
  source: "usda_fdc" as const,
  externalId: "173424",
  barcode: null,
  name: "Egg, whole, cooked, hard-boiled",
  brand: null,
  servingQty: 100,
  servingUnit: "g",
  calories: 155,
  proteinG: 12.6,
  carbsG: 1.1,
  fatG: 10.6,
  fiberG: 0,
  sugarG: 1.1,
  sodiumMg: 124,
  nutrientsExtra: {
    portions: [
      { label: "1 cup, chopped", grams: 136 },
      { label: "1 large", grams: 50 },
    ],
  },
  sourcePayload: {},
};

async function saveFood(
  userId: string,
  name: string,
  over: Partial<Parameters<typeof createCustomFood>[1]> = {},
) {
  return createCustomFood(userId, {
    name,
    brand: null,
    servingQty: 1,
    servingUnit: "egg",
    calories: 78,
    proteinG: 6,
    carbsG: 0.6,
    fatG: 5,
    fiberG: 0,
    sugarG: 0,
    sodiumMg: 62,
    ...over,
  });
}

async function log(userId: string, input: LogFoodItemInput, confirmed = false) {
  const parsed = parseLogFoodItemInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return logFood(
    {
      userId,
      loggedOn: new Date("2026-11-18T00:00:00Z"),
      dateKey: "2026-11-18",
      meal: "breakfast",
      confirmed,
    },
    parsed.mode,
  );
}

const twoEggs = { food_name: "boiled eggs", quantity: 2 };

describe("logging foods by name through the MCP", () => {
  let userId: string;

  beforeEach(async () => {
    await resetTestDb();
    vi.clearAllMocks();
    vi.mocked(searchFdcFoods).mockResolvedValue([
      usdaHit("173424", "Egg, whole, hard-boiled"),
      usdaHit("2", "Egg, white, cooked"),
    ]);
    vi.mocked(fetchFdcFood).mockResolvedValue(usdaEgg);
    vi.mocked(searchOffProducts).mockResolvedValue([]);
    userId = (await createTestUser()).id;
  });

  it("logs a saved favorite to the meal without any outside request", async () => {
    await saveFood(userId, "Boiled egg", { calories: 90 });
    const favorite = await saveFood(userId, "Hard-boiled eggs");
    await toggleFavorite(userId, favorite.id);

    const result = await log(userId, twoEggs);
    expect(result).toMatchObject({
      kind: "logged",
      addedToFavorites: false,
      entry: {
        foodId: favorite.id,
        meal: "breakfast",
        quantityValue: 2,
        caloriesSnapshot: 156,
      },
    });
    expect(searchFdcFoods).not.toHaveBeenCalled();
    expect(searchOffProducts).not.toHaveBeenCalled();
  });

  it("previews an unsaved food, then logs and favorites it after a yes", async () => {
    for (const name of ["Fried egg", "Egg salad", "Eggplant"]) {
      await saveFood(userId, name);
    }
    const first = await log(userId, twoEggs, true);
    if (first.kind !== "pending") throw new Error("expected a preview");
    expect(first.data).toMatchObject({
      status: "needs_confirmation",
      food: {
        serving: "1 large (50 g)",
        perServing: { calories: 77.5, proteinG: 6.3 },
      },
      total: { calories: 155 },
      alternatives: [{ fdcId: "2" }],
    });
    expect(await prisma.foodEntry.count()).toBe(0);
    expect(await prisma.favorite.count()).toBe(0);

    const confirmWith = first.data.confirmWith as LogFoodItemInput;
    const unconfirmed = await log(userId, confirmWith);
    expect(unconfirmed.kind).toBe("pending");
    expect(await prisma.foodEntry.count()).toBe(0);

    const second = await log(userId, confirmWith, true);
    expect(second).toMatchObject({
      kind: "logged",
      addedToFavorites: true,
      entry: { quantityValue: 2, quantityUnit: "1 large" },
    });
    if (second.kind === "logged") {
      expect(second.entry.caloriesSnapshot).toBeCloseTo(155);
    }

    // The favorite now answers the same request by itself.
    vi.mocked(searchFdcFoods).mockClear();
    const again = await log(userId, twoEggs);
    expect(again).toMatchObject({ kind: "logged", addedToFavorites: false });
    expect(searchFdcFoods).not.toHaveBeenCalled();
  });

  it("asks when saved foods tie or only loosely fit", async () => {
    await saveFood(userId, "Boiled egg");
    await saveFood(userId, "Hard boiled eggs", { calories: 90 });
    const tie = await log(userId, twoEggs);
    expect(tie).toMatchObject({
      kind: "pending",
      data: { status: "choose_saved_food" },
    });

    await saveFood(userId, "Peanut butter");
    const loose = await log(userId, { food_name: "butter" });
    expect(loose).toMatchObject({
      data: { savedFoods: [{ name: "Peanut butter" }] },
    });
    expect(await prisma.foodEntry.count()).toBe(0);
    expect(searchFdcFoods).not.toHaveBeenCalled();
  });

  it("asks for an amount instead of reading 100 g as one item", async () => {
    await saveFood(userId, "Boiled egg", { servingQty: 100, servingUnit: "g" });
    const result = await log(userId, twoEggs);
    expect(result).toMatchObject({ data: { status: "needs_amount" } });
    expect(await prisma.foodEntry.count()).toBe(0);
  });

  it("falls back to Open Food Facts only when USDA has nothing, then says not found", async () => {
    vi.mocked(searchFdcFoods).mockResolvedValue([]);
    const result = await log(userId, { food_name: "zorble bar" });
    expect(searchOffProducts).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ data: { status: "not_found" } });
    expect(await prisma.food.count()).toBe(0);
  });

  it("previews typed-in nutrition, favorites it once, and reuses it", async () => {
    const shake = { food_name: "Protein shake", grams: 300, calories: 200, protein: 30 };
    expect((await log(userId, shake)).kind).toBe("pending");
    expect(await prisma.food.count()).toBe(0);

    expect(await log(userId, shake, true)).toMatchObject({
      kind: "logged",
      addedToFavorites: true,
    });
    const again = await log(userId, { ...shake, grams: 150, calories: 100, protein: 15 });
    expect(again).toMatchObject({
      kind: "logged",
      entry: { caloriesSnapshot: 100 },
    });
    expect(await prisma.food.count()).toBe(1);
  });

  it("saves a confirmed barcode from the product it measured, fetched once", async () => {
    const barcode = "012345678905";
    const getByBarcode = vi.mocked(openFoodFactsAdapter.getByBarcode);
    getByBarcode.mockResolvedValue({
      ...usdaEgg,
      source: "open_food_facts",
      externalId: barcode,
      barcode,
      servingQty: 40,
    });
    expect((await log(userId, { barcode })).kind).toBe("pending");
    expect(await prisma.food.count()).toBe(0);

    getByBarcode.mockClear();
    expect(await log(userId, { barcode }, true)).toMatchObject({
      kind: "logged",
      addedToFavorites: true,
      entry: { quantityValue: 1, quantityUnit: "serving", caloriesSnapshot: 155 },
    });
    expect(getByBarcode).toHaveBeenCalledOnce();
  });

  it.each([
    { servingQty: 100, servingUnit: "g" },
    { servingQty: 3, servingUnit: "cookie" },
  ])("logs one serving of a barcode with no amount, new or saved: %o", async (serving) => {
    const barcode = "012345678905";
    vi.mocked(openFoodFactsAdapter.getByBarcode).mockResolvedValue({
      ...usdaEgg,
      ...serving,
      source: "open_food_facts",
      externalId: barcode,
      barcode,
      nutrientsExtra: {},
    });
    const oneServing = {
      kind: "logged",
      entry: { quantityValue: 1, quantityUnit: "serving", caloriesSnapshot: 155 },
    };
    expect(await log(userId, { barcode }, true)).toMatchObject(oneServing);
    expect(await log(userId, { barcode })).toMatchObject(oneServing);
  });

  it("still logs saved foods by id in grams", async () => {
    const food = await saveFood(userId, "Oats", { servingQty: 40, servingUnit: "g", calories: 150 });
    expect(await log(userId, { foodId: food.id, grams: 80 })).toMatchObject({
      kind: "logged",
      entry: { caloriesSnapshot: 300 },
    });
  });
});
