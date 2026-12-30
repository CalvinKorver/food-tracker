import { z } from "zod";
import {
  requireScopes,
  type McpServer,
  type ScopeChallengeHandler,
} from "@modelcontextprotocol/server";
import { resolveDiaryDate } from "@/lib/dates";
import { deleteFoodEntry, getDiaryDay } from "@/lib/diary";
import { prisma } from "@/lib/db";
import { isMealType, type FoodListItem } from "@/lib/food-shared";
import {
  getUserFoodByBarcode,
  searchFoods,
  updateFoodEntry,
} from "@/lib/foods";
import { goalsFromUser, parseGoalInput } from "@/lib/goals";
import { matchSavedFoods } from "@/lib/mcp/find-food";
import { logFood } from "@/lib/mcp/log-food";
import { parseLogFoodItemInput } from "@/lib/mcp/log-food-item";
import {
  mealWindowsFromUser,
  suggestedMealInTimeZone,
} from "@/lib/meal-windows";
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
        "Search for a food without logging it. To log a food, call log_food_item with its name instead; it does this search itself. By default the user's saved foods (favorites, custom foods, scans, recipes, logged before) are checked first, USDA is searched only when none is a decent match, and Open Food Facts only when USDA has nothing. Pass source to search one catalog directly. Use foodId (personal), fdcId (USDA), or barcode (packaged) with log_food_item.",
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
            "Where to search: all (default; saved foods first, outside catalogs only if needed), personal (saved recipes/customs/favorites/recents), usda, or packaged (Open Food Facts)",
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

        let savedMatchFound = false;

        if (effectiveSource === "all" || effectiveSource === "personal") {
          const [matches, contains] = await Promise.all([
            trimmed ? matchSavedFoods(user.id, trimmed) : [],
            searchFoods(user.id, "all", trimmed),
          ]);
          const decent = matches.filter((m) => m.level !== "possible");
          savedMatchFound = decent.length > 0;
          const rest = [
            ...matches.filter((m) => m.level === "possible").map((m) => m.food),
            ...contains,
          ].sort((a, b) => {
            if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
          const byId = new Map(
            [...decent.map((m) => m.food), ...rest].map((f) => [f.id, f]),
          );
          personalFoods = [...byId.values()]
            .slice(0, 20)
            .map(serializePersonalFood);
        }

        const searchOutside =
          effectiveSource === "all" && !savedMatchFound && trimmed.length >= 3;

        if (effectiveSource === "usda" || searchOutside) {
          try {
            const { searchFdcFoods } = await import("@/lib/sources/usda-fdc");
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
        }

        if (
          effectiveSource === "packaged" ||
          (searchOutside && usdaFoods.length === 0)
        ) {
          try {
            const { searchOffProducts } = await import(
              "@/lib/sources/open-food-facts"
            );
            packagedFoods = (await searchOffProducts(trimmed)).slice(0, 15);
          } catch (err) {
            if (effectiveSource === "packaged") throw err;
            warnings.push(
              `Packaged food search unavailable: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }

        return text({
          personalFoods,
          foods: usdaFoods,
          packagedFoods,
          ...(effectiveSource === "all" && savedMatchFound
            ? {
                note: "Saved foods matched, so USDA and packaged foods were not searched. Pass source to search them anyway.",
              }
            : {}),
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
        "Look up a packaged food by 8–14 digit UPC/EAN barcode (the user's saved foods first, then Open Food Facts) and return its serving size and macros. Saves nothing: foodId is null when the user doesn't have this food yet. Use log_food_item with the barcode to add it.",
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
        const saved = await getUserFoodByBarcode(user.id, barcode);
        if (saved) {
          return text({ saved: true, food: serializePersonalFood(saved) });
        }
        const { openFoodFactsAdapter } = await import(
          "@/lib/sources/open-food-facts"
        );
        const product = await openFoodFactsAdapter.getByBarcode(barcode);
        if (!product) {
          return errorText("Product not found");
        }
        return text({
          saved: false,
          food: {
            foodId: null,
            barcode: product.barcode ?? barcode,
            name: product.name,
            brand: product.brand,
            source: product.source,
            isFavorite: false,
            servingQty: product.servingQty,
            servingUnit: product.servingUnit,
            calories: product.calories,
            proteinG: product.proteinG,
            carbsG: product.carbsG,
            fatG: product.fatG,
            fiberG: product.fiberG,
            sugarG: product.sugarG,
            sodiumMg: product.sodiumMg,
          },
        });
      } catch (err) {
        return errorText(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "log_food_item",
    {
      description:
        "Log one food to a meal in the diary. Start here for requests like \"add 2 boiled eggs to breakfast\": pass food_name \"boiled eggs\", quantity 2, meal \"breakfast\". The user's favorites and other saved foods are matched first and logged right away. A food they haven't saved is not logged: the result has status needs_confirmation with its nutrition. Tell the user in text what you will add and its calories, protein, carbs and fat per serving, wait for their yes, then call again with confirmWith and confirmed true, which logs it and saves it as a favorite. Always check status; only ok: true means it was logged. Make one call per food. Identify the food by exactly one of food_name, foodId, fdcId or barcode.",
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
          .describe("Food name without the amount, e.g. \"boiled eggs\". Add grams and calories only to create a new food from nutrition the user gave you."),
        grams: z.number().positive().optional().describe("Amount in grams"),
        quantity: z
          .number()
          .positive()
          .optional()
          .describe("How many, e.g. 2 for two eggs (default 1). Leave out when passing grams."),
        unit: z
          .string()
          .optional()
          .describe(
            "What quantity counts, only if the user said one: cup, slice, large, oz, serving",
          ),
        unitMode: z
          .enum(["serving", "food", "recipe"])
          .optional()
          .describe("Exact unit mode; prefer unit"),
        selectedUnit: z
          .string()
          .optional()
          .describe("Native unit or portion label when unitMode is food"),
        calories: z
          .number()
          .nonnegative()
          .optional()
          .describe("Total for the given grams, as are protein, carbs and fat"),
        protein: z.number().nonnegative().optional(),
        carbs: z.number().nonnegative().optional(),
        fat: z.number().nonnegative().optional(),
        date: z
          .string()
          .default("today")
          .describe('Diary day: "today" or YYYY-MM-DD'),
        meal: z
          .enum(["breakfast", "lunch", "dinner", "snack"])
          .optional()
          .describe(
            "Meal the user named. If omitted, today's entries use the user's meal times; other days use snack.",
          ),
        confirmed: z
          .boolean()
          .default(false)
          .describe(
            "True only after the user saw this new food's nutrition and said yes. Never set it on the first call.",
          ),
      }),
      scopeChallenge: WRITE_SCOPE,
    },
    async (args) => {
      try {
        const user = await loadUser(await getUserId());
        const resolved = resolveDiaryDate(args.date ?? "today", user.timezone);
        if (!resolved) {
          return errorText(`Invalid date: ${args.date}`);
        }

        const parsed = parseLogFoodItemInput(args);
        if (!parsed.ok) {
          return errorText(parsed.error);
        }

        const meal =
          args.meal ??
          (resolved.isToday
            ? suggestedMealInTimeZone(
                new Date(),
                mealWindowsFromUser(user),
                user.timezone,
              )
            : "snack");

        const result = await logFood(
          {
            userId: user.id,
            loggedOn: resolved.date,
            dateKey: resolved.key,
            meal,
            confirmed: args.confirmed === true,
          },
          parsed.mode,
        );
        if (result.kind === "error") return errorText(result.message);
        if (result.kind === "pending") return text(result.data);
        return text({
          ok: true,
          status: "logged",
          entry: serializeEntry(result.entry, resolved.key),
          addedToFavorites: result.addedToFavorites,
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
