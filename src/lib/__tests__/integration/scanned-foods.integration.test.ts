import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import {
  createCustomFood,
  deleteCustomFood,
  getCustomFood,
} from "@/lib/custom-food";
import {
  barcodeVariants,
  findOrCreateScannedFood,
  listAllCustomFoods,
  listAllFoods,
} from "@/lib/foods";
import { openFoodFactsAdapter } from "@/lib/sources/open-food-facts";
import { createTestUser, resetTestDb } from "../helpers/db";

const NUTELLA = "3017620422003";

vi.mock("@/lib/sources/open-food-facts", () => ({
  openFoodFactsAdapter: {
    getByBarcode: vi.fn(async (code: string) => {
      if (code !== "3017620422003") return null;
      return {
        source: "open_food_facts",
        externalId: code,
        barcode: code,
        name: "Nutella",
        brand: "Ferrero",
        servingQty: 15,
        servingUnit: "g",
        calories: 80,
        proteinG: 0.9,
        carbsG: 8.6,
        fatG: 4.7,
        fiberG: 0,
        sugarG: 8.4,
        sodiumMg: 16,
        nutrientsExtra: {},
        sourcePayload: { code },
      };
    }),
  },
}));

const getByBarcode = vi.mocked(openFoodFactsAdapter.getByBarcode);

describe("scanned foods", () => {
  beforeEach(async () => {
    await resetTestDb();
    getByBarcode.mockClear();
  });

  it("first scan saves the product as the user's own barcode food", async () => {
    const user = await createTestUser();
    const food = await findOrCreateScannedFood(user.id, NUTELLA);

    expect(food?.name).toBe("Nutella");
    expect(food?.source).toBe("barcode");
    const row = await prisma.food.findUniqueOrThrow({ where: { id: food!.id } });
    expect(row.userId).toBe(user.id);
    expect(row.barcode).toBe(NUTELLA);
    expect(row.externalId).toBeNull();
    expect(getByBarcode).toHaveBeenCalledTimes(1);
  });

  it("a second scan reuses the saved food without calling Open Food Facts", async () => {
    const user = await createTestUser();
    const first = await findOrCreateScannedFood(user.id, NUTELLA);
    const second = await findOrCreateScannedFood(user.id, ` ${NUTELLA} `);

    expect(second?.id).toBe(first?.id);
    expect(getByBarcode).toHaveBeenCalledTimes(1);
    expect(await prisma.food.count()).toBe(1);
  });

  it("gives each user their own copy", async () => {
    const a = await createTestUser();
    const b = await createTestUser();
    const foodA = await findOrCreateScannedFood(a.id, NUTELLA);
    const foodB = await findOrCreateScannedFood(b.id, NUTELLA);

    expect(foodA?.id).not.toBe(foodB?.id);
    expect(await prisma.food.count({ where: { barcode: NUTELLA } })).toBe(2);
  });

  it("returns null when the product is unknown and saves nothing", async () => {
    const user = await createTestUser();
    expect(await findOrCreateScannedFood(user.id, "99999999")).toBeNull();
    expect(await prisma.food.count()).toBe(0);
  });

  it("finds a hand-entered food saved with the scanned barcode", async () => {
    const user = await createTestUser();
    const custom = await createCustomFood(user.id, {
      name: "Local Bakery Bread",
      brand: null,
      servingQty: 1,
      servingUnit: "slice",
      calories: 90,
      proteinG: 3,
      carbsG: 17,
      fatG: 1,
      fiberG: 1,
      sugarG: 2,
      sodiumMg: 150,
      barcode: "12345670",
    });

    const found = await findOrCreateScannedFood(user.id, "12345670");
    expect(found?.id).toBe(custom.id);
    expect(found?.source).toBe("custom");
    expect(getByBarcode).not.toHaveBeenCalled();
  });

  it("matches UPC-A and EAN-13 forms of the same code", async () => {
    expect(barcodeVariants("012345678905")).toEqual([
      "012345678905",
      "0012345678905",
    ]);
    expect(barcodeVariants("0012345678905")).toEqual([
      "0012345678905",
      "012345678905",
    ]);

    const user = await createTestUser();
    const custom = await createCustomFood(user.id, {
      name: "Sparkling Water",
      brand: null,
      servingQty: 355,
      servingUnit: "ml",
      calories: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
      fiberG: 0,
      sugarG: 0,
      sodiumMg: 0,
      barcode: "012345678905",
    });
    const found = await findOrCreateScannedFood(user.id, "0012345678905");
    expect(found?.id).toBe(custom.id);
  });

  it("shows scanned foods in the Foods tab and All list, and lets them be deleted", async () => {
    const user = await createTestUser();
    const food = await findOrCreateScannedFood(user.id, NUTELLA);

    const custom = await listAllCustomFoods(user.id);
    expect(custom.map((f) => f.id)).toContain(food!.id);
    const all = await listAllFoods(user.id);
    expect(all.map((f) => f.id)).toContain(food!.id);

    expect(await getCustomFood(user.id, food!.id)).not.toBeNull();
    expect(await deleteCustomFood(user.id, food!.id)).toEqual({ ok: true });
  });
});
