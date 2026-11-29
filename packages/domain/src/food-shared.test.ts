import { describe, expect, it } from "vitest";
import { matchesFoodQuery } from "./food-shared";

describe("matchesFoodQuery", () => {
  const food = { name: "Greek Yogurt", brand: "Fage" };

  it("matches everything for an empty or blank query", () => {
    expect(matchesFoodQuery(food, "")).toBe(true);
    expect(matchesFoodQuery(food, "   ")).toBe(true);
  });

  it("matches name substrings ignoring case and surrounding space", () => {
    expect(matchesFoodQuery(food, "yog")).toBe(true);
    expect(matchesFoodQuery(food, "  GREEK ")).toBe(true);
  });

  it("matches the brand", () => {
    expect(matchesFoodQuery(food, "fag")).toBe(true);
  });

  it("handles a missing brand", () => {
    expect(matchesFoodQuery({ name: "Apple", brand: null }, "fage")).toBe(false);
    expect(matchesFoodQuery({ name: "Apple" }, "app")).toBe(true);
  });

  it("rejects non-matches", () => {
    expect(matchesFoodQuery(food, "oat")).toBe(false);
  });
});
