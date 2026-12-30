import { describe, expect, it } from "vitest";
import { parseLogFoodItemInput } from "@/lib/mcp/log-food-item";

const grams = (quantity: number) => ({
  kind: "exact",
  quantity,
  unitMode: "food",
  selectedUnit: "g",
});

describe("parseLogFoodItemInput", () => {
  it("routes every identity with grams", () => {
    expect(parseLogFoodItemInput({ fdcId: "171477", grams: 150 })).toEqual({
      ok: true,
      mode: { kind: "catalog", fdcId: "171477", amount: grams(150) },
    });
    expect(parseLogFoodItemInput({ foodId: "food-1", grams: 100 })).toEqual({
      ok: true,
      mode: { kind: "existing", foodId: "food-1", amount: grams(100) },
    });
    expect(
      parseLogFoodItemInput({ barcode: "0012345678905", grams: 45 }),
    ).toEqual({
      ok: true,
      mode: { kind: "barcode", barcode: "0012345678905", amount: grams(45) },
    });
  });

  it("looks up a bare name and keeps the count for later", () => {
    expect(
      parseLogFoodItemInput({ food_name: " boiled eggs ", quantity: 2 }),
    ).toEqual({
      ok: true,
      mode: {
        kind: "name",
        foodName: "boiled eggs",
        amount: { kind: "count", quantity: 2, unit: undefined },
      },
    });
  });

  it("keeps an explicit unitMode", () => {
    expect(
      parseLogFoodItemInput({
        foodId: "food-1",
        quantity: 2,
        unitMode: "serving",
      }),
    ).toEqual({
      ok: true,
      mode: {
        kind: "existing",
        foodId: "food-1",
        amount: {
          kind: "exact",
          quantity: 2,
          unitMode: "serving",
          selectedUnit: undefined,
        },
      },
    });
  });

  it("rejects macros without calories", () => {
    expect(
      parseLogFoodItemInput({ food_name: "Shake", grams: 300, protein: 30 }).ok,
    ).toBe(false);
  });

  it("routes ad-hoc macros from food_name + grams", () => {
    const result = parseLogFoodItemInput({
      food_name: "Protein shake",
      grams: 300,
      calories: 200,
      protein: 30,
      carbs: 10,
      fat: 3,
    });
    expect(result).toEqual({
      ok: true,
      mode: {
        kind: "adhoc",
        foodName: "Protein shake",
        grams: 300,
        calories: 200,
        proteinG: 30,
        carbsG: 10,
        fatG: 3,
      },
    });
  });

  it("reads a barcode with no amount as one serving", () => {
    const barcode = "0012345678905";
    expect(parseLogFoodItemInput({ barcode })).toEqual({
      ok: true,
      mode: {
        kind: "barcode",
        barcode,
        amount: { kind: "exact", quantity: 1, unitMode: "serving" },
      },
    });
    expect(parseLogFoodItemInput({ barcode, quantity: 2 })).toMatchObject({
      mode: { amount: { kind: "count", quantity: 2 } },
    });
  });

  it("rejects invalid barcode format", () => {
    expect(parseLogFoodItemInput({ barcode: "abc123" })).toEqual({
      ok: false,
      error: "barcode must be 8 to 14 digits",
    });
  });

  it("rejects multiple identity paths", () => {
    const result = parseLogFoodItemInput({
      fdcId: "1",
      foodId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      grams: 50,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/exactly one/i);
    }

    const barcodeAndName = parseLogFoodItemInput({
      barcode: "0012345678905",
      food_name: "Bar",
      grams: 50,
    });
    expect(barcodeAndName.ok).toBe(false);
  });

  it("rejects missing identity", () => {
    const result = parseLogFoodItemInput({ grams: 50 });
    expect(result.ok).toBe(false);
  });

  it("rejects non-positive grams", () => {
    const result = parseLogFoodItemInput({ fdcId: "1", grams: 0 });
    expect(result).toEqual({
      ok: false,
      error: "grams must be greater than 0",
    });
  });
});
