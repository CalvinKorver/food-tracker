import {
  amountUnitsFor,
  resolveFoodAmount,
  type AmountFood,
  type AmountResult,
  type ResolvedAmount,
} from "@food-tracker/domain";
import type { FoodEntry, MealType } from "@/generated/prisma/client";
import { createCustomFood } from "@/lib/custom-food";
import {
  portionsFromNutrientsExtra,
  type FoodListItem,
} from "@/lib/food-shared";
import {
  addFavorite,
  createFoodEntry,
  getFoodListItem,
  getUserFoodByBarcode,
  saveScannedFood,
  selectUsdaFood,
} from "@/lib/foods";
import {
  errorMessage,
  findOutsideFoods,
  isSavedFood,
  matchSavedFoods,
  pickSavedFood,
} from "@/lib/mcp/find-food";
import type {
  LogFoodItemAmount,
  LogFoodItemMode,
} from "@/lib/mcp/log-food-item";
import { foodMultiplier } from "@/lib/quantity";
import type { RecipeNutrientTotals as Nutrition } from "@/lib/recipes";
import type { NormalizedFood } from "@/lib/sources/types";

/** The fields a food needs to be described and measured, saved or not. */
type LoggableFood = AmountFood & Nutrition & { brand: string | null };

type LogFoodContext = {
  userId: string;
  loggedOn: Date;
  dateKey: string;
  meal: MealType;
  /** The person has seen this food's nutrition and said yes. */
  confirmed: boolean;
};

export type LogFoodResult =
  | { kind: "logged"; entry: FoodEntry; addedToFavorites: boolean }
  /** Nothing was logged; `data` tells the assistant what to do next. */
  | { kind: "pending"; data: Record<string, unknown> }
  | { kind: "error"; message: string };

function fromListItem(food: FoodListItem): LoggableFood {
  return { ...food, servingIsItem: food.source !== "usda_fdc" };
}

function fromNormalized(food: NormalizedFood): LoggableFood {
  return {
    ...food,
    servingIsItem: food.source !== "usda_fdc",
    servingsPerRecipe: null,
    portions: portionsFromNutrientsExtra(food.nutrientsExtra),
  };
}

function measure(
  food: LoggableFood,
  amount: LogFoodItemAmount,
  query?: string,
): AmountResult {
  if (amount.kind === "count") {
    return resolveFoodAmount(food, { ...amount, query });
  }
  try {
    foodMultiplier(food, amount);
    return { ok: true, amount };
  } catch (err) {
    return {
      ok: false,
      error: errorMessage(err),
      units: amountUnitsFor(food),
    };
  }
}

function scaled(food: Nutrition, by: number): Nutrition {
  const round = (n: number) => Math.round(n * by * 10) / 10;
  return {
    calories: round(food.calories),
    proteinG: round(food.proteinG),
    carbsG: round(food.carbsG),
    fatG: round(food.fatG),
    fiberG: round(food.fiberG),
    sugarG: round(food.sugarG),
    sodiumMg: round(food.sodiumMg),
  };
}

/** What one of the counted thing is, e.g. "1 large (50 g)" for an egg. */
function describeServing(food: LoggableFood, measured: AmountResult) {
  const base = { serving: `${food.servingQty} ${food.servingUnit}`, by: 1 };
  if (!measured.ok || measured.amount.unitMode !== "food") return base;
  const unit = measured.amount.selectedUnit;
  const portion = food.portions.find((p) => p.label === unit);
  if (!portion) return base;
  return {
    serving: `${portion.label} (${portion.grams} g)`,
    by: foodMultiplier(food, { ...measured.amount, quantity: 1 }),
  };
}

function preview(
  food: LoggableFood,
  measured: AmountResult,
  ctx: LogFoodContext,
  confirmWith: Record<string, unknown>,
) {
  const { serving, by } = describeServing(food, measured);
  return {
    status: "needs_confirmation",
    logged: false,
    food: {
      name: food.name,
      brand: food.brand,
      serving,
      perServing: scaled(food, by),
    },
    ...(measured.ok
      ? {
          amount: {
            quantity: measured.amount.quantity,
            unit: measured.amount.selectedUnit ?? measured.amount.unitMode,
          },
          total: scaled(food, foodMultiplier(food, measured.amount)),
        }
      : { amountProblem: measured.error, units: measured.units }),
    date: ctx.dateKey,
    meal: ctx.meal,
    confirmWith: { ...confirmWith, date: ctx.dateKey, meal: ctx.meal },
    nextStep: `Not saved or logged yet. Tell the user in text which food you will add, its serving size, and its calories, protein, carbs and fat per serving, and that it will be saved as a favorite. ${
      measured.ok
        ? ""
        : "Also ask how much they had, and pass it as grams, or as quantity plus one of the units listed. "
    }Only after they say yes, call log_food_item with confirmWith and confirmed: true.`,
  };
}

function needsAmount(
  food: LoggableFood,
  foodId: string,
  measured: Extract<AmountResult, { ok: false }>,
  ctx: LogFoodContext,
) {
  return {
    status: "needs_amount",
    logged: false,
    foodId,
    name: food.name,
    problem: measured.error,
    units: measured.units,
    date: ctx.dateKey,
    meal: ctx.meal,
    nextStep:
      "Nothing was logged. Call log_food_item again with this foodId, date and meal, and either grams or a quantity plus one of the units. Ask the user if the amount isn't clear.",
  };
}

/** The amount fields to repeat on the confirming call. */
function amountArgs(
  measured: AmountResult,
  asked: LogFoodItemAmount,
): Record<string, unknown> {
  const amount = measured.ok ? measured.amount : asked;
  if (!("unitMode" in amount)) {
    return { quantity: amount.quantity, unit: amount.unit };
  }
  const { quantity, unitMode, selectedUnit } = amount;
  return unitMode === "food" && selectedUnit === "g"
    ? { grams: quantity }
    : { quantity, unitMode, selectedUnit };
}

async function writeEntry(
  ctx: LogFoodContext,
  foodId: string,
  amount: ResolvedAmount,
  favorite: boolean,
): Promise<LogFoodResult> {
  const entry = await createFoodEntry({
    userId: ctx.userId,
    foodId,
    loggedOn: ctx.loggedOn,
    meal: ctx.meal,
    ...amount,
  });
  if (favorite) await addFavorite(ctx.userId, foodId);
  return { kind: "logged", entry, addedToFavorites: favorite };
}

/** Log a food that has a row; foods new to this user need a yes first. */
async function logKnownFood(
  ctx: LogFoodContext,
  item: FoodListItem,
  amount: LogFoodItemAmount,
  { saved, query }: { saved: boolean; query?: string },
): Promise<LogFoodResult> {
  const food = fromListItem(item);
  const measured = measure(food, amount, query);
  if (!saved && !ctx.confirmed) {
    return {
      kind: "pending",
      data: preview(food, measured, ctx, {
        foodId: item.id,
        ...amountArgs(measured, amount),
      }),
    };
  }
  if (!measured.ok) {
    return { kind: "pending", data: needsAmount(food, item.id, measured, ctx) };
  }
  return writeEntry(ctx, item.id, measured.amount, !saved);
}

async function logByBarcode(
  ctx: LogFoodContext,
  barcode: string,
  amount: LogFoodItemAmount,
): Promise<LogFoodResult> {
  const saved = await getUserFoodByBarcode(ctx.userId, barcode);
  if (saved) return logKnownFood(ctx, saved, amount, { saved: true });

  const { openFoodFactsAdapter } = await import(
    "@/lib/sources/open-food-facts"
  );
  const product = await openFoodFactsAdapter.getByBarcode(barcode);
  if (!product) return { kind: "error", message: "Product not found" };

  const food = fromNormalized(product);
  // With no amount given, a scanned product means one serving.
  const eaten: LogFoodItemAmount =
    amount.kind === "count" && amount.quantity === undefined && !amount.unit
      ? { kind: "exact", quantity: 1, unitMode: "serving" }
      : amount;
  const measured = measure(food, eaten);
  if (!ctx.confirmed || !measured.ok) {
    return {
      kind: "pending",
      data: preview(food, measured, ctx, {
        barcode,
        ...amountArgs(measured, eaten),
      }),
    };
  }
  const created = await saveScannedFood(ctx.userId, barcode, product);
  return writeEntry(ctx, created.id, measured.amount, true);
}

async function logByName(
  ctx: LogFoodContext,
  name: string,
  amount: LogFoodItemAmount,
): Promise<LogFoodResult> {
  const pick = pickSavedFood(await matchSavedFoods(ctx.userId, name));
  if (pick.kind === "match") {
    return logKnownFood(ctx, pick.food, amount, { saved: true, query: name });
  }
  if (pick.kind === "choose") {
    return {
      kind: "pending",
      data: {
        status: "choose_saved_food",
        logged: false,
        savedFoods: pick.foods.map((food) => ({
          foodId: food.id,
          name: food.name,
          brand: food.brand,
          isFavorite: food.isFavorite,
          serving: `${food.servingQty} ${food.servingUnit}`,
          perServing: scaled(food, 1),
        })),
        date: ctx.dateKey,
        meal: ctx.meal,
        nextStep:
          "Nothing was logged. If exactly one of these is clearly what the user meant, call log_food_item with its foodId and the same quantity, date and meal. If several fit, ask the user which one. If none fit, call search_foods with source usda.",
      },
    };
  }

  const { best, alternatives, warnings } = await findOutsideFoods(name);
  const notes = warnings.length > 0 ? { warnings } : {};
  if (!best) {
    return {
      kind: "pending",
      data: {
        status: "not_found",
        logged: false,
        alternatives,
        ...notes,
        nextStep:
          "Nothing was logged. Ask the user for a different name, or for the grams and calories (plus protein, carbs and fat), then call log_food_item with food_name and those values.",
      },
    };
  }
  const food = fromNormalized(best);
  const measured = measure(food, amount, name);
  return {
    kind: "pending",
    data: {
      ...preview(food, measured, ctx, {
        ...(best.source === "usda_fdc"
          ? { fdcId: best.externalId }
          : { barcode: best.barcode }),
        ...amountArgs(measured, amount),
      }),
      alternatives,
      alternativesNote:
        "If the food above is not what the user meant, call log_food_item with an alternative's fdcId or barcode, without confirmed, to see its nutrition.",
      ...notes,
    },
  };
}

/** Same grams-to-nutrition ratio, allowing for rounding. */
function sameDensity(
  food: FoodListItem,
  mode: Extract<LogFoodItemMode, { kind: "adhoc" }>,
): boolean {
  if (food.servingUnit !== "g") return false;
  const by = mode.grams / food.servingQty;
  return (
    [
      [food.calories, mode.calories],
      [food.proteinG, mode.proteinG],
      [food.carbsG, mode.carbsG],
      [food.fatG, mode.fatG],
    ] as const
  ).every(([saved, given]) => {
    return Math.abs(saved * by - given) <= Math.max(0.5, given * 0.01);
  });
}

async function logNewFood(
  ctx: LogFoodContext,
  mode: Extract<LogFoodItemMode, { kind: "adhoc" }>,
): Promise<LogFoodResult> {
  const matches = await matchSavedFoods(ctx.userId, mode.foodName);
  const same = matches.find(
    (m) => m.level === "exact" && sameDensity(m.food, mode),
  );
  if (same) {
    return logKnownFood(
      ctx,
      same.food,
      {
        kind: "exact",
        quantity: mode.grams,
        unitMode: "food",
        selectedUnit: "g",
      },
      { saved: true },
    );
  }

  const input = {
    name: mode.foodName,
    brand: null,
    servingQty: mode.grams,
    servingUnit: "g",
    calories: mode.calories,
    proteinG: mode.proteinG,
    carbsG: mode.carbsG,
    fatG: mode.fatG,
    fiberG: 0,
    sugarG: 0,
    sodiumMg: 0,
  };
  const amount: ResolvedAmount = { quantity: 1, unitMode: "serving" };
  if (!ctx.confirmed) {
    const similar = matches.slice(0, 5).map(({ food }) => ({
      foodId: food.id,
      name: food.name,
      serving: `${food.servingQty} ${food.servingUnit}`,
      calories: food.calories,
    }));
    return {
      kind: "pending",
      data: {
        ...preview(
          { ...input, servingIsItem: true, servingsPerRecipe: null, portions: [] },
          { ok: true, amount },
          ctx,
          {
            food_name: mode.foodName,
            grams: mode.grams,
            calories: mode.calories,
            protein: mode.proteinG,
            carbs: mode.carbsG,
            fat: mode.fatG,
          },
        ),
        ...(similar.length > 0 ? { similarSavedFoods: similar } : {}),
      },
    };
  }
  const custom = await createCustomFood(ctx.userId, input);
  return writeEntry(ctx, custom.id, amount, true);
}

export async function logFood(
  ctx: LogFoodContext,
  mode: LogFoodItemMode,
): Promise<LogFoodResult> {
  switch (mode.kind) {
    case "name":
      return logByName(ctx, mode.foodName, mode.amount);
    case "adhoc":
      return logNewFood(ctx, mode);
    case "barcode":
      return logByBarcode(ctx, mode.barcode, mode.amount);
    case "catalog": {
      const food = await selectUsdaFood(mode.fdcId, ctx.userId);
      return logKnownFood(ctx, food, mode.amount, {
        saved: await isSavedFood(ctx.userId, food),
      });
    }
    case "existing": {
      const food = await getFoodListItem(ctx.userId, mode.foodId);
      if (!food) return { kind: "error", message: "Food not found" };
      return logKnownFood(ctx, food, mode.amount, {
        saved: await isSavedFood(ctx.userId, food),
      });
    }
  }
}
