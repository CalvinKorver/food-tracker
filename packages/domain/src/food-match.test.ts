import { describe, expect, it } from "vitest";
import { matchFoodName } from "./food-match";

const level = (name: string, query: string, brand?: string) =>
  matchFoodName({ name, brand }, query);

describe("matchFoodName", () => {
  it.each([
    ["Boiled egg", "boiled eggs"],
    ["Hard boiled eggs", "boiled egg"],
    ["Hardboiled Egg", "hard-boiled eggs"],
    ["Egg, whole, cooked, hard-boiled", "boiled eggs"],
    ["Chocolate chip cookies", "chocolate chip cookie"],
    ["Fage Greek Yogurt", "greek yogurt", "Fage"],
    ["Crème brûlée", "creme brulee"],
  ])("%s is exact for %s", (name, query, brand?: string) => {
    expect(level(name, query, brand)).toBe("exact");
  });

  it.each([
    ["Eggs", "boiled eggs"],
    ["Fried egg", "eggs"],
    ["Milk", "whole milk"],
  ])("%s is close for %s", (name, query) => {
    expect(level(name, query)).toBe("close");
  });

  it.each([
    ["Peanut butter", "butter"],
    ["Rolled Oats", "oats"],
    ["Milk, reduced fat, 2% milkfat", "whole milk"],
  ])("%s is only possible for %s", (name, query) => {
    expect(level(name, query)).toBe("possible");
  });

  it.each([
    ["Fried egg", "boiled eggs"],
    ["Egg salad", "boiled eggs"],
    ["Egg salad with dill", "eggs"],
    ["Eggplant", "eggs"],
    ["Chicken breast, raw", "cooked chicken breast"],
    ["Toast", "boiled eggs"],
    ["Boiled potatoes", "boiled"],
  ])("%s is no match for %s", (name, query) => {
    expect(level(name, query)).toBeNull();
  });

  it("asks when only the brand was named", () => {
    expect(level("Greek Yogurt", "fage", "Fage")).toBe("possible");
  });
});
