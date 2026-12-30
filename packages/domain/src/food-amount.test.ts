import { describe, expect, it } from "vitest";
import { resolveFoodAmount, type AmountFood } from "./food-amount";

const usdaEgg: AmountFood = {
  name: "Egg, whole, cooked, hard-boiled",
  servingIsItem: false,
  servingQty: 100,
  servingUnit: "g",
  servingsPerRecipe: null,
  portions: [
    { label: "1 cup, chopped", grams: 136 },
    { label: "1 tbsp", grams: 8.5 },
    { label: "1 large", grams: 50 },
  ],
};
const own = (over: Partial<AmountFood>): AmountFood => ({
  ...usdaEgg,
  servingIsItem: true,
  portions: [],
  ...over,
});
const amount = (food: AmountFood, input: Parameters<typeof resolveFoodAmount>[1]) => {
  const result = resolveFoodAmount(food, input);
  return result.ok ? result.amount : null;
};

describe("resolveFoodAmount", () => {
  it("counts items by a stored single-item portion, never cups", () => {
    const two = { quantity: 2, unitMode: "food", selectedUnit: "1 large" };
    expect(amount(usdaEgg, { quantity: 2 })).toEqual(two);
    expect(amount(usdaEgg, { quantity: 2, unit: "eggs" })).toEqual(two);
    expect(amount(usdaEgg, { quantity: 2, unit: "large" })).toEqual(two);
  });

  it("prefers the food's own unit, then a size named in the query", () => {
    const egg = {
      ...usdaEgg,
      portions: [
        { label: "1 extra large", grams: 56 },
        { label: "1 large", grams: 50 },
        { label: "1 egg", grams: 49 },
      ],
    };
    expect(amount(egg, { quantity: 1 })?.selectedUnit).toBe("1 egg");
    expect(
      amount(egg, { quantity: 1, query: "extra large eggs" })?.selectedUnit,
    ).toBe("1 extra large");
  });

  it("scales by the count inside a portion label", () => {
    const food = { ...usdaEgg, portions: [{ label: "0.5 cup, sliced", grams: 60 }] };
    expect(amount(food, { quantity: 1, unit: "cups" })).toEqual({
      quantity: 2,
      unitMode: "food",
      selectedUnit: "0.5 cup, sliced",
    });
  });

  it("uses the saved serving for the user's own foods, except 100 g", () => {
    expect(amount(own({ servingQty: 50 }), { quantity: 2 })).toEqual({
      quantity: 2,
      unitMode: "serving",
    });
    expect(amount(own({}), { quantity: 2 })).toBeNull();
    expect(
      amount(own({ servingQty: 3, servingUnit: "cookie" }), { quantity: 2 }),
    ).toEqual({ quantity: 2, unitMode: "food", selectedUnit: "cookie" });
  });

  it("accepts weight units and explicit servings", () => {
    expect(amount(usdaEgg, { quantity: 3, unit: "ounces" })?.selectedUnit).toBe("oz");
    expect(amount(usdaEgg, { quantity: 1, unit: "servings" })?.unitMode).toBe("serving");
  });

  it("fails with the usable units instead of guessing", () => {
    const result = resolveFoodAmount({ ...usdaEgg, portions: [] }, { quantity: 2 });
    expect(result).toMatchObject({ ok: false, units: ["serving", "g", "oz"] });
    expect(resolveFoodAmount(usdaEgg, { quantity: 1, unit: "bowl" }).ok).toBe(false);
  });
});
