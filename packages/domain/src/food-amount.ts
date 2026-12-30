import { foodWords, singularWord } from "./food-words";
import {
  RECIPE_UNIT_KEY,
  SERVING_UNIT_KEY,
  isWeightUnit,
  normalizeUnitKey,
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

/** "1 large (2 oz)" → one [large]; "0.5 cup, sliced" → half a [cup]. */
function parseLabel(label: string): { count: number; words: string[] } {
  const main = label.replace(/\(.*?\)/g, " ").split(",")[0] ?? "";
  const lead = main.trim().match(/^(\d*\.?\d+)\s+(.*)$/);
  const count = lead ? Number(lead[1]) : 1;
  return {
    count: count > 0 ? count : 1,
    words: foodWords(lead ? lead[2]! : main).map((w) => UNIT_ALIASES[w] ?? w),
  };
}

function isMeasure(unit: string): boolean {
  return unitKey(unit)
    .split(/\s+/)
    .some((w) => MEASURE_WORDS.has(w));
}

export function amountUnitsFor(food: AmountFood): string[] {
  const native = food.servingUnit.trim();
  return [
    ...new Set([
      SERVING_UNIT_KEY,
      ...(isWeightUnit(native) ? ["g", "oz"] : [native]),
      ...food.portions.map((p) => p.label),
      ...(food.servingsPerRecipe ? [RECIPE_UNIT_KEY] : []),
    ]),
  ].filter(Boolean);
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
  const portion = (p: QuantityPortion): AmountResult => ({
    ok: true,
    amount: {
      quantity: quantity / parseLabel(p.label).count,
      unitMode: "food",
      selectedUnit: p.label,
    },
  });
  const servings: AmountResult = {
    ok: true,
    amount: { quantity, unitMode: "serving" },
  };
  const native: AmountResult = {
    ok: true,
    amount: { quantity, unitMode: "food", selectedUnit: food.servingUnit },
  };
  const fail = (error: string): AmountResult => ({
    ok: false,
    error,
    units: amountUnitsFor(food),
  });

  // Portions convert through grams, so they need a weight serving.
  const portions = isWeightUnit(food.servingUnit)
    ? food.portions.filter((p) => p.label && p.grams > 0)
    : [];

  if (input.unit?.trim()) {
    const exact = portions.find((p) => p.label === input.unit!.trim());
    if (exact) {
      return {
        ok: true,
        amount: { quantity, unitMode: "food", selectedUnit: exact.label },
      };
    }
    const unit = unitKey(input.unit);
    if (unit === unitKey(food.servingUnit)) return native;
    if (unit === SERVING_UNIT_KEY) return servings;
    if (unit === RECIPE_UNIT_KEY && food.servingsPerRecipe) {
      return { ok: true, amount: { quantity, unitMode: "recipe" } };
    }
    if (isWeightUnit(unit) && isWeightUnit(food.servingUnit)) {
      return {
        ok: true,
        amount: { quantity, unitMode: "food", selectedUnit: unit },
      };
    }
    const words = foodWords(unit).map((w) => UNIT_ALIASES[w] ?? w);
    const key = words.join(" ");
    const hit =
      portions.find((p) => parseLabel(p.label).words.join(" ") === key) ??
      portions.find((p) =>
        parseLabel(p.label).words.join(" ").startsWith(`${key} `),
      );
    if (hit) return portion(hit);
    // "2 eggs" said as quantity 2, unit "egg": the unit is the food itself.
    const nameWords = foodWords(food.name);
    if (!words.every((w) => nameWords.includes(w))) {
      return fail(`"${input.unit.trim()}" is not a unit for ${food.name}`);
    }
  }

  if (unitKey(food.servingUnit) === SERVING_UNIT_KEY) return servings;
  if (!isMeasure(food.servingUnit)) return native;

  // The food's own size words first, then the usual default size.
  const nameWords = new Set(foodWords(food.name));
  const wanted = new Set(foodWords(input.query ?? ""));
  const items = portions
    .map((p) => {
      const { words } = parseLabel(p.label);
      return {
        p,
        words,
        size: words.filter((w) => !nameWords.has(w)).join(" "),
      };
    })
    .filter((i) => i.words.length > 0 && !i.words.some((w) => MEASURE_WORDS.has(w)));
  const pick =
    items.find((i) => i.size && i.size.split(" ").every((w) => wanted.has(w))) ??
    items.find((i) => i.size === "") ??
    items.find((i) => i.size === "medium") ??
    items.find((i) => i.size === "large") ??
    (items.length === 1 ? items[0] : undefined);
  if (pick) return portion(pick.p);

  // A saved "Protein bar, 60 g" is one bar; 100 g is just a label default.
  const generic =
    food.servingQty === 100 && ["g", "ml"].includes(unitKey(food.servingUnit));
  if (food.servingIsItem && !generic) return servings;

  return fail(
    `Can't tell how much one ${food.name} weighs. Give grams or a unit.`,
  );
}
