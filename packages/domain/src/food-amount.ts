import { foodWords, singularWord } from "./food-words";
import {
  RECIPE_UNIT_KEY,
  SERVING_UNIT_KEY,
  isWeightUnit,
  normalizeUnitKey,
  unitOptionsFor,
  type QuantityPortion,
  type QuantityUnitMode,
} from "./quantity";

export type AmountFood = {
  name: string;
  /** Whether one serving is one of the thing (own or packaged foods). */
  servingIsItem: boolean;
  servingQty: number;
  servingUnit: string;
  servingsPerRecipe: number | null;
  portions: QuantityPortion[];
};

export type ResolvedAmount = {
  quantity: number;
  unitMode: QuantityUnitMode;
  selectedUnit?: string;
};

export type AmountResult =
  | { ok: true; amount: ResolvedAmount }
  | { ok: false; error: string; units: string[] };

const UNIT_ALIASES: Record<string, string> = {
  gram: "g",
  kilogram: "kg",
  kilo: "kg",
  ounce: "oz",
  pound: "lb",
  milliliter: "ml",
  millilitre: "ml",
  tablespoon: "tbsp",
  teaspoon: "tsp",
};

/** Units that measure an amount rather than count items. */
const MEASURE_WORDS = new Set(
  foodWords("g kg oz lb ml l liter litre cup tbsp tsp fl fluid quart pint serving container package"),
);

function unitKey(unit: string): string {
  const key = singularWord(normalizeUnitKey(unit).replace(/\.$/, ""));
  return UNIT_ALIASES[key] ?? key;
}

/** Words of a unit or portion, with unit names in their short form. */
function unitWords(text: string): string[] {
  return foodWords(text).map((w) => UNIT_ALIASES[w] ?? w);
}

/** "1 large (2 oz)" → one [large]; "0.5 cup, sliced" → half a [cup]. */
function parseLabel(label: string): { count: number; words: string[] } {
  const main = label.replace(/\(.*?\)/g, " ").split(",")[0] ?? "";
  const lead = main.trim().match(/^(\d*\.?\d+)\s+(.*)$/);
  const count = lead ? Number(lead[1]) : 1;
  return {
    count: count > 0 ? count : 1,
    words: unitWords(lead ? lead[2]! : main),
  };
}

function isMeasure(unit: string): boolean {
  return unitKey(unit)
    .split(/\s+/)
    .some((w) => MEASURE_WORDS.has(w));
}

/** The app's unit choices, plus ounces for anything weighed. */
export function amountUnitsFor(food: AmountFood): string[] {
  const units = unitOptionsFor(food);
  return isWeightUnit(food.servingUnit) && !units.includes("oz")
    ? [...units, "oz"]
    : units;
}

/**
 * Turn "2", "2 large" or "3 oz" into an amount the diary can store. Fails
 * rather than guessing when a bare count has no clear item size, so "2 eggs"
 * is never logged as 2 × 100 g.
 */
export function resolveFoodAmount(
  food: AmountFood,
  input: { quantity?: number; unit?: string; query?: string },
): AmountResult {
  const quantity = input.quantity ?? 1;
  const ok = (
    unitMode: QuantityUnitMode,
    selectedUnit?: string,
    count = quantity,
  ): AmountResult => ({
    ok: true,
    amount: { quantity: count, unitMode, ...(selectedUnit ? { selectedUnit } : {}) },
  });
  const fail = (error: string): AmountResult => ({
    ok: false,
    error,
    units: amountUnitsFor(food),
  });

  // Portions convert through grams, so they need a weight serving.
  const portions = isWeightUnit(food.servingUnit)
    ? food.portions
        .filter((p) => p.label && p.grams > 0)
        .map(({ label }) => ({ label, ...parseLabel(label) }))
    : [];
  const okPortion = (p: (typeof portions)[number]) =>
    ok("food", p.label, quantity / p.count);
  const nameWords = new Set(foodWords(food.name));

  const unitText = input.unit?.trim();
  if (unitText) {
    if (portions.some((p) => p.label === unitText)) return ok("food", unitText);
    const unit = unitKey(unitText);
    if (unit === unitKey(food.servingUnit)) return ok("food", food.servingUnit);
    if (unit === SERVING_UNIT_KEY) return ok("serving");
    if (unit === RECIPE_UNIT_KEY && food.servingsPerRecipe) return ok("recipe");
    if (isWeightUnit(unit) && isWeightUnit(food.servingUnit)) {
      return ok("food", unit);
    }
    const words = unitWords(unit);
    const key = words.join(" ");
    const hit =
      portions.find((p) => p.words.join(" ") === key) ??
      portions.find((p) => p.words.join(" ").startsWith(`${key} `));
    if (hit) return okPortion(hit);
    // "2 eggs" said as quantity 2, unit "egg": the unit is the food itself.
    if (!words.every((w) => nameWords.has(w))) {
      return fail(`"${unitText}" is not a unit for ${food.name}`);
    }
  }

  if (unitKey(food.servingUnit) === SERVING_UNIT_KEY) return ok("serving");
  if (!isMeasure(food.servingUnit)) return ok("food", food.servingUnit);

  // The food's own size words first, then the usual default size.
  const wanted = new Set(foodWords(input.query ?? ""));
  const items = portions
    .filter(
      (p) => p.words.length > 0 && !p.words.some((w) => MEASURE_WORDS.has(w)),
    )
    .map((p) => ({
      ...p,
      size: p.words.filter((w) => !nameWords.has(w)).join(" "),
    }));
  const pick =
    items.find((i) => i.size && i.size.split(" ").every((w) => wanted.has(w))) ??
    items.find((i) => i.size === "") ??
    items.find((i) => i.size === "medium") ??
    items.find((i) => i.size === "large") ??
    (items.length === 1 ? items[0] : undefined);
  if (pick) return okPortion(pick);

  // A saved "Protein bar, 60 g" is one bar; 100 g is just a label default.
  const generic =
    food.servingQty === 100 && ["g", "ml"].includes(unitKey(food.servingUnit));
  if (food.servingIsItem && !generic) return ok("serving");

  return fail(
    `Can't tell how much one ${food.name} weighs. Give grams or a unit.`,
  );
}
