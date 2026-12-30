import { QUANTITY_UNIT_MODES } from "@food-tracker/contracts";
import type { ResolvedAmount } from "@food-tracker/domain";
import type { QuantityUnitMode } from "@/lib/quantity";

export type LogFoodItemInput = {
  fdcId?: string;
  foodId?: string;
  barcode?: string;
  food_name?: string;
  grams?: number;
  quantity?: number;
  unitMode?: QuantityUnitMode;
  selectedUnit?: string;
  unit?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  date?: string;
  meal?: string;
};

/** How much was eaten, before it is checked against the food's own units. */
export type LogFoodItemAmount =
  | ({ kind: "exact" } & ResolvedAmount)
  /** A count such as 2 (eggs), resolved once the food is known. */
  | { kind: "count"; quantity?: number; unit?: string };

export type LogFoodItemMode =
  | { kind: "catalog"; fdcId: string; amount: LogFoodItemAmount }
  | { kind: "existing"; foodId: string; amount: LogFoodItemAmount }
  | { kind: "barcode"; barcode: string; amount: LogFoodItemAmount }
  | { kind: "name"; foodName: string; amount: LogFoodItemAmount }
  | {
      kind: "adhoc";
      foodName: string;
      grams: number;
      calories: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
    };

export type LogFoodItemParseResult =
  | { ok: true; mode: LogFoodItemMode }
  | { ok: false; error: string };

const BARCODE_RE = /^\d{8,14}$/;

function positiveNumber(value: unknown, label: string): number | string {
  if (typeof value !== "number" || !Number.isFinite(value) || !(value > 0)) {
    return `${label} must be greater than 0`;
  }
  return value;
}

function nonNegNumber(value: unknown, fallback: number): number | string {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "Nutrient values must be zero or positive";
  }
  return value;
}

function parseAmount(input: LogFoodItemInput): LogFoodItemAmount | string {
  if (input.grams != null) {
    const grams = positiveNumber(input.grams, "grams");
    if (typeof grams === "string") return grams;
    return {
      kind: "exact",
      quantity: grams,
      unitMode: "food",
      selectedUnit: "g",
    };
  }

  let quantity: number | undefined;
  if (input.quantity !== undefined) {
    const parsed = positiveNumber(input.quantity, "quantity");
    if (typeof parsed === "string") return parsed;
    quantity = parsed;
  }
  if (input.unitMode !== undefined) {
    if (!QUANTITY_UNIT_MODES.includes(input.unitMode)) {
      return "Invalid unitMode";
    }
    return {
      kind: "exact",
      quantity: quantity ?? 1,
      unitMode: input.unitMode,
      selectedUnit: input.selectedUnit,
    };
  }
  const unit = input.unit ?? input.selectedUnit;
  // A scanned product with no amount means one serving of it.
  if (input.barcode?.trim() && quantity === undefined && !unit?.trim()) {
    return { kind: "exact", quantity: 1, unitMode: "serving" };
  }
  return { kind: "count", quantity, unit };
}

function parseNewFood(
  foodName: string,
  input: LogFoodItemInput,
): LogFoodItemParseResult {
  const grams = positiveNumber(input.grams, "grams");
  if (typeof grams === "string") return { ok: false, error: grams };
  const calories = nonNegNumber(input.calories, 0);
  if (typeof calories === "string") return { ok: false, error: calories };
  const proteinG = nonNegNumber(input.protein, 0);
  if (typeof proteinG === "string") return { ok: false, error: proteinG };
  const carbsG = nonNegNumber(input.carbs, 0);
  if (typeof carbsG === "string") return { ok: false, error: carbsG };
  const fatG = nonNegNumber(input.fat, 0);
  if (typeof fatG === "string") return { ok: false, error: fatG };

  return {
    ok: true,
    mode: {
      kind: "adhoc",
      foodName,
      grams,
      calories,
      proteinG,
      carbsG,
      fatG,
    },
  };
}

/** Resolve exactly one identity path for log_food_item. */
export function parseLogFoodItemInput(
  input: LogFoodItemInput,
): LogFoodItemParseResult {
  const fdcId = input.fdcId?.trim() || "";
  const foodId = input.foodId?.trim() || "";
  const barcode = input.barcode?.trim() || "";
  const foodName = input.food_name?.trim() || "";

  const identities = [
    Boolean(fdcId),
    Boolean(foodId),
    Boolean(barcode),
    Boolean(foodName),
  ].filter(Boolean).length;
  if (identities !== 1) {
    return {
      ok: false,
      error: "Provide exactly one of fdcId, foodId, barcode, or food_name",
    };
  }

  if (barcode && !BARCODE_RE.test(barcode)) {
    return { ok: false, error: "barcode must be 8 to 14 digits" };
  }

  // A name with calories describes a new food; a bare name is looked up.
  if (foodName && input.calories !== undefined) {
    return parseNewFood(foodName, input);
  }
  if (
    foodName &&
    [input.protein, input.carbs, input.fat].some((v) => v !== undefined)
  ) {
    return { ok: false, error: "Give calories along with the macros" };
  }

  const amount = parseAmount(input);
  if (typeof amount === "string") return { ok: false, error: amount };
  if (foodName) return { ok: true, mode: { kind: "name", foodName, amount } };
  if (fdcId) return { ok: true, mode: { kind: "catalog", fdcId, amount } };
  if (foodId) return { ok: true, mode: { kind: "existing", foodId, amount } };
  return { ok: true, mode: { kind: "barcode", barcode, amount } };
}
