import { z } from "zod";
import {
  requireScopes,
  type McpServer,
  type ScopeChallengeHandler,
} from "@modelcontextprotocol/server";
import { createCustomFood } from "@/lib/custom-food";
import { resolveDiaryDate } from "@/lib/dates";
import { deleteFoodEntry, getDiaryDay } from "@/lib/diary";
import { prisma } from "@/lib/db";
import { isMealType, type FoodListItem } from "@/lib/food-shared";
import {
  createFoodEntry,
  searchFoods,
  selectUsdaFood,
  updateFoodEntry,
  upsertOffFood,
} from "@/lib/foods";
import { goalsFromUser, parseGoalInput } from "@/lib/goals";
import { parseLogFoodItemInput } from "@/lib/mcp/log-food-item";
import { openFoodFactsAdapter } from "@/lib/sources/open-food-facts";
import type { FoodEntry, MealType } from "@/generated/prisma/client";

const READ_SCOPE: ScopeChallengeHandler = (ctx) =>
  ctx.authInfo?.scopes.includes("mcp:tools")
    ? undefined
    : requireScopes("mcp:read")(ctx);

const WRITE_SCOPE: ScopeChallengeHandler = (ctx) =>
  !ctx.authInfo || ctx.authInfo.scopes.includes("mcp:tools")
    ? undefined
    : { scopes: ["mcp:read", "mcp:tools"] };

function text(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorText(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true as const,
  };
}

function formatDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function serializeEntry(entry: FoodEntry, dateKey?: string) {
  return {
    id: entry.id,
    foodId: entry.foodId,
    name: entry.foodNameSnapshot,
    date: dateKey ?? formatDateKey(entry.loggedOn),
    meal: entry.meal,
    quantityValue: entry.quantityValue,
    quantityUnit: entry.quantityUnit,
    calories: entry.caloriesSnapshot,
    proteinG: entry.proteinGSnapshot,
    carbsG: entry.carbsGSnapshot,
    fatG: entry.fatGSnapshot,
  };
}

function serializePersonalFood(food: FoodListItem) {
  return {
    foodId: food.id,
    name: food.name,
    brand: food.brand,
    source: food.source,
    isFavorite: food.isFavorite,
    servingQty: food.servingQty,
    servingUnit: food.servingUnit,
    servingsPerRecipe: food.servingsPerRecipe,
    portions: food.portions,
    calories: food.calories,
    proteinG: food.proteinG,
    carbsG: food.carbsG,
    fatG: food.fatG,
    fiberG: food.fiberG,
    sugarG: food.sugarG,
    sodiumMg: food.sodiumMg,
  };
}

function serializeDiaryDay(
  day: Awaited<ReturnType<typeof getDiaryDay>>,
  meta: { key: string; label: string },
) {
  return {
    date: meta.key,
    label: meta.label,
    totals: day.totals,
    meals: day.meals.map((group) => ({
      meal: group.meal,
      label: group.label,
      entries: group.entries.map((entry) => ({
        id: entry.id,
        foodId: entry.foodId,
        name: entry.foodNameSnapshot,
        quantityValue: entry.quantityValue,
        quantityUnit: entry.quantityUnit,
        calories: entry.caloriesSnapshot,
        proteinG: entry.proteinGSnapshot,
        carbsG: entry.carbsGSnapshot,
        fatG: entry.fatGSnapshot,
      })),
    })),
  };
}

async function loadUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new Error(`User ${userId} not found`);
  }
  return user;
}

/** Register diary/goals/search/log tools bound to a resolved user id. */
export function registerFoodTrackerTools(
  server: McpServer,
  getUserId: () => Promise<string>,
) {
  server.registerTool(
    "get_diary_day",
    {
      description:
        "Get diary totals and meal entries for a day. Pass today or YYYY-MM-DD.",
      inputSchema: z.object({
        date: z
          .string()
          .default("today")
          .describe('Diary day: "today" or YYYY-MM-DD'),
      }),
      scopeChallenge: READ_SCOPE,
    },
    async ({ date }) => {
      try {
        const user = await loadUser(await getUserId());
        const resolved = resolveDiaryDate(date, user.timezone);
        if (!resolved) {
          return errorText(`Invalid date: ${date}`);
        }
        const day = await getDiaryDay(user.id, resolved.date);
        return text(serializeDiaryDay(day, resolved));
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "get_goals",
    {
      description: "Get the current user's daily calorie and macro gram goals.",
      inputSchema: z.object({}),
      scopeChallenge: READ_SCOPE,
    },
    async () => {
      try {
        const user = await loadUser(await getUserId());
        return text({ goals: goalsFromUser(user) });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "update_goals",
    {
      description:
        "Set daily calorie and macro gram goals. Macro calories (P×4 + C×4 + F×9) must match the calorie goal within 1%.",
      inputSchema: z.object({
        calorieGoal: z.number().positive().describe("Daily calorie target"),
        proteinGoalG: z.number().nonnegative().describe("Protein grams per day"),
        carbsGoalG: z.number().nonnegative().describe("Carb grams per day"),
        fatGoalG: z.number().nonnegative().describe("Fat grams per day"),
      }),
      scopeChallenge: WRITE_SCOPE,
    },
    async (args) => {
      try {
        const parsed = parseGoalInput(args);
        if (!parsed.ok) {
          return errorText(parsed.error.message);
        }
        const user = await loadUser(await getUserId());
        await prisma.user.update({
          where: { id: user.id },
          data: {
            calorieGoal: parsed.data.calorieGoal,
            proteinGoalG: parsed.data.proteinGoalG,
            carbsGoalG: parsed.data.carbsGoalG,
            fatGoalG: parsed.data.fatGoalG,
          },
        });
        return text({ ok: true, goals: parsed.data });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "search_foods",
    {
      description:
        "Search the user's saved foods/recipes/favorites/recents, the USDA FoodData Central catalog, and Open Food Facts packaged foods. Use foodId (personal), fdcId (USDA), or barcode (packaged) with log_food_item.",
      inputSchema: z.object({
        query: z
          .string()
          .optional()
          .default("")
          .describe(
            "Food name query (optional when source is personal; at least 3 characters for USDA/packaged catalogs)",
          ),
        source: z
          .enum(["all", "personal", "usda", "packaged"])
          .default("all")
          .describe(
            "Catalog to search: all (default), personal (saved recipes/customs/favorites/recents), usda, or packaged (Open Food Facts)",
          ),
      }),
      scopeChallenge: READ_SCOPE,
    },
    async ({ query, source }) => {
      try {
        const user = await loadUser(await getUserId());
        const trimmed = (query ?? "").trim();
        const effectiveSource = source ?? "all";

        if (
          (effectiveSource === "usda" || effectiveSource === "packaged") &&
          trimmed.length < 3
        ) {
          return errorText(
            "Query must be at least 3 characters for catalog search",
          );
        }

        const warnings: string[] = [];
        let personalFoods: ReturnType<typeof serializePersonalFood>[] = [];
        let usdaFoods: Array<{
          fdcId: string;
          name: string;
          displayName: string;
          brand: string | null;
          dataType: string | null;
          caloriesPer100g: number | null;
          variantCount: number;
        }> = [];
        let packagedFoods: Array<{
          barcode: string;
          name: string;
          brand: string | null;
        }> = [];

        const tasks: Promise<void>[] = [];

        if (effectiveSource === "all" || effectiveSource === "personal") {
          tasks.push(
            searchFoods(user.id, "all", trimmed).then((hits) => {
              const sorted = [...hits].sort((a, b) => {
                if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
                return a.name.localeCompare(b.name);
              });
              personalFoods = sorted.slice(0, 20).map(serializePersonalFood);
            }),
          );
        }

        if (
          (effectiveSource === "all" || effectiveSource === "usda") &&
          trimmed.length >= 3
        ) {
          tasks.push(
            (async () => {
              try {
                const { searchFdcFoods } = await import(
                  "@/lib/sources/usda-fdc"
                );
                const hits = await searchFdcFoods(trimmed);
                usdaFoods = hits.map((hit) => ({
                  fdcId: hit.fdcId,
                  name: hit.name,
                  displayName: hit.displayName,
                  brand: hit.brand,
                  dataType: hit.dataType,
                  caloriesPer100g: hit.caloriesPer100g,
                  variantCount: hit.variants.length,
                }));
              } catch (err) {
                if (effectiveSource === "usda") throw err;
                warnings.push(
                  `USDA search unavailable: ${err instanceof Error ? err.message : String(err)}`,
                );
              }
            })(),
          );
        }

        if (
          (effectiveSource === "all" || effectiveSource === "packaged") &&
          trimmed.length >= 3
        ) {
          tasks.push(
            (async () => {
              try {
                const { searchOffProducts } = await import(
                  "@/lib/sources/open-food-facts"
                );
                const hits = await searchOffProducts(trimmed);
                packagedFoods = hits.slice(0, 15);
              } catch (err) {
                if (effectiveSource === "packaged") throw err;
                warnings.push(
                  `Packaged food search unavailable: ${err instanceof Error ? err.message : String(err)}`,
                );
              }
            })(),
          );
        }

        await Promise.all(tasks);

        return text({
          personalFoods,
          foods: usdaFoods,
          packagedFoods,
          ...(warnings.length > 0 ? { warnings } : {}),
        });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "lookup_barcode",
    {
      description:
        "Look up a packaged food by 8–14 digit UPC/EAN barcode via Open Food Facts, save it to the catalog, and return its foodId, serving size, and macros.",
      inputSchema: z.object({
        barcode: z
          .string()
          .regex(/^\d{8,14}$/, "Barcode must be 8 to 14 digits")
          .describe("8–14 digit UPC/EAN barcode"),
      }),
      scopeChallenge: READ_SCOPE,
    },
    async ({ barcode }) => {
      try {
        const user = await loadUser(await getUserId());
        const normalized = await openFoodFactsAdapter.getByBarcode(
          barcode.trim(),
        );
        if (!normalized) {
          return errorText("Product not found");
        }
        const food = await upsertOffFood(normalized, user.id);
        return text({ food: serializePersonalFood(food) });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "log_food_item",
    {
      description:
        "Log a food to the diary. Provide exactly one of: fdcId (from search_foods) + grams; foodId + grams (or quantity/unitMode); barcode + grams (or quantity/unitMode); or food_name + grams with optional macros.",
      inputSchema: z.object({
        fdcId: z.string().optional().describe("USDA FDC id from search_foods"),
        foodId: z.string().optional().describe("Existing food UUID in the DB"),
        barcode: z
          .string()
          .optional()
          .describe("8–14 digit packaged food barcode"),
        food_name: z
          .string()
          .optional()
          .describe("Ad-hoc custom food name when macros are known"),
        grams: z.number().positive().optional().describe("Amount in grams"),
        quantity: z
          .number()
          .positive()
          .optional()
          .describe("Amount when using foodId or barcode without grams"),
        unitMode: z
          .enum(["serving", "food", "recipe"])
          .optional()
          .describe("Unit mode with foodId/barcode + quantity (default serving)"),
        selectedUnit: z
          .string()
          .optional()
          .describe("Native unit when unitMode is food"),
        calories: z.number().nonnegative().optional(),
        protein: z.number().nonnegative().optional(),
        carbs: z.number().nonnegative().optional(),
        fat: z.number().nonnegative().optional(),
        date: z
          .string()
          .default("today")
          .describe('Diary day: "today" or YYYY-MM-DD'),
        meal: z
          .enum(["breakfast", "lunch", "dinner", "snack"])
          .default("snack")
          .describe("Meal slot (default snack)"),
      }),
      scopeChallenge: WRITE_SCOPE,
    },
    async (args) => {
      try {
        const user = await loadUser(await getUserId());
        const meal = args.meal ?? "snack";
        if (!isMealType(meal)) {
          return errorText("Invalid meal");
        }
        const resolved = resolveDiaryDate(args.date ?? "today", user.timezone);
        if (!resolved) {
          return errorText(`Invalid date: ${args.date}`);
        }

        const parsed = parseLogFoodItemInput(args);
        if (!parsed.ok) {
          return errorText(parsed.error);
        }

        let foodId: string;
        let quantity: number;
        let unitMode: "serving" | "food" | "recipe";
        let selectedUnit: string | undefined;

        if (parsed.mode.kind === "catalog") {
          const food = await selectUsdaFood(parsed.mode.fdcId, user.id);
          foodId = food.id;
          quantity = parsed.mode.grams;
          unitMode = "food";
          selectedUnit = "g";
        } else if (parsed.mode.kind === "existing") {
          foodId = parsed.mode.foodId;
          quantity = parsed.mode.quantity;
          unitMode = parsed.mode.unitMode;
          selectedUnit = parsed.mode.selectedUnit;
        } else if (parsed.mode.kind === "barcode") {
          const normalized = await openFoodFactsAdapter.getByBarcode(
            parsed.mode.barcode,
          );
          if (!normalized) {
            return errorText("Product not found");
          }
          const food = await upsertOffFood(normalized, user.id);
          foodId = food.id;
          quantity = parsed.mode.quantity;
          unitMode = parsed.mode.unitMode;
          selectedUnit = parsed.mode.selectedUnit;
        } else {
          const custom = await createCustomFood(user.id, {
            name: parsed.mode.foodName,
            brand: null,
            servingQty: parsed.mode.grams,
            servingUnit: "g",
            calories: parsed.mode.calories,
            proteinG: parsed.mode.proteinG,
            carbsG: parsed.mode.carbsG,
            fatG: parsed.mode.fatG,
            fiberG: 0,
            sugarG: 0,
            sodiumMg: 0,
          });
          foodId = custom.id;
          quantity = 1;
          unitMode = "serving";
        }

        const entry = await createFoodEntry({
          userId: user.id,
          foodId,
          loggedOn: resolved.date,
          meal: meal as MealType,
          quantity,
          unitMode,
          selectedUnit,
        });

        return text({
          ok: true,
          entry: serializeEntry(entry, resolved.key),
        });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "update_food_entry",
    {
      description:
        "Update a logged diary entry's quantity (in its existing unit), move it to another meal slot, or both. Pass at least one of quantity or meal; an omitted field keeps its current value.",
      inputSchema: z.object({
        entryId: z.string().uuid().describe("Diary entry UUID from get_diary_day or log_food_item"),
        quantity: z
          .number()
          .positive()
          .optional()
          .describe("New quantity in the entry's current unit (omit to keep it)"),
        meal: z
          .enum(["breakfast", "lunch", "dinner", "snack"])
          .optional()
          .describe("Target meal slot (omit to keep it)"),
      }),
      scopeChallenge: WRITE_SCOPE,
    },
    async ({ entryId, quantity, meal }) => {
      try {
        const user = await loadUser(await getUserId());
        if (quantity === undefined && meal === undefined) {
          return errorText("Provide quantity, meal, or both");
        }
        if (meal !== undefined && !isMealType(meal)) {
          return errorText("Invalid meal");
        }
        const updated = await updateFoodEntry(user.id, entryId, {
          quantity,
          meal: meal as MealType | undefined,
        });
        if (!updated) {
          return errorText("Entry not found");
        }
        return text({
          ok: true,
          entry: serializeEntry(updated),
        });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "delete_food_entry",
    {
      description: "Delete a logged food entry from the diary by entryId.",
      inputSchema: z.object({
        entryId: z
          .string()
          .uuid()
          .describe("Diary entry UUID from get_diary_day or log_food_item"),
      }),
      scopeChallenge: WRITE_SCOPE,
    },
    async ({ entryId }) => {
      try {
        const user = await loadUser(await getUserId());
        const deleted = await deleteFoodEntry(user.id, entryId);
        if (!deleted) {
          return errorText("Entry not found");
        }
        return text({ ok: true, deleted: true, entryId });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
