import {
  matchFoodName,
  matchesFoodQuery,
  type FoodMatchLevel,
} from "@food-tracker/domain";
import { prisma } from "@/lib/db";
import { USER_FOOD_SOURCES, type FoodListItem } from "@/lib/food-shared";
import { listAllFoods, listFavoriteFoods } from "@/lib/foods";
import type { NormalizedFood } from "@/lib/sources/types";

export type SavedMatch = { food: FoodListItem; level: FoodMatchLevel };

function isOwnFood(food: FoodListItem): boolean {
  return (USER_FOOD_SOURCES as readonly string[]).includes(food.source);
}

/** Favorites, then the user's own foods, then foods they have logged. */
function savedRank(food: FoodListItem): number {
  if (food.isFavorite) return 0;
  return isOwnFood(food) ? 1 : 2;
}

const LEVEL_RANK: Record<FoodMatchLevel, number> = {
  exact: 0,
  close: 1,
  possible: 2,
};

/** Every saved food that could answer `query`, best first. */
export async function matchSavedFoods(
  userId: string,
  query: string,
): Promise<SavedMatch[]> {
  const [favorites, others] = await Promise.all([
    listFavoriteFoods(userId),
    listAllFoods(userId),
  ]);
  return rankSavedFoods([...others, ...favorites], query);
}

/** Saved foods to list for a search: matches first, then name fragments. */
export async function searchSavedFoods(
  userId: string,
  query: string,
): Promise<{ foods: FoodListItem[]; matched: boolean }> {
  const [favorites, others] = await Promise.all([
    query ? listFavoriteFoods(userId) : [],
    listAllFoods(userId),
  ]);
  const matches = rankSavedFoods([...others, ...favorites], query);
  const decent = matches.filter((m) => m.level !== "possible");
  const rest = [
    ...matches.filter((m) => m.level === "possible").map((m) => m.food),
    ...others.filter((f) => matchesFoodQuery(f, query)),
  ].sort(
    (a, b) =>
      Number(b.isFavorite) - Number(a.isFavorite) ||
      a.name.localeCompare(b.name),
  );
  const byId = new Map(
    [...decent.map((m) => m.food), ...rest].map((f) => [f.id, f]),
  );
  return { foods: [...byId.values()], matched: decent.length > 0 };
}

function rankSavedFoods(foods: FoodListItem[], query: string): SavedMatch[] {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const matches: SavedMatch[] = [];
  for (const food of byId.values()) {
    const level = matchFoodName(food, query);
    if (level) matches.push({ food, level });
  }
  return matches.sort(
    (a, b) =>
      LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
      savedRank(a.food) - savedRank(b.food) ||
      a.food.name.localeCompare(b.food.name),
  );
}

function sameNutrition(a: FoodListItem, b: FoodListItem): boolean {
  return (
    a.servingQty === b.servingQty &&
    a.servingUnit === b.servingUnit &&
    a.calories === b.calories &&
    a.proteinG === b.proteinG &&
    a.carbsG === b.carbsG &&
    a.fatG === b.fatG
  );
}

export type SavedPick =
  | { kind: "match"; food: FoodListItem }
  | { kind: "choose"; foods: FoodListItem[] }
  | { kind: "none" };

/** One clear winner, a tie to ask about, or nothing decent. */
export function pickSavedFood(matches: SavedMatch[]): SavedPick {
  const best = matches[0];
  if (!best) return { kind: "none" };
  if (best.level === "possible") {
    return { kind: "choose", foods: matches.slice(0, 8).map((m) => m.food) };
  }
  const tied = matches.filter(
    (m) =>
      m.level === best.level && savedRank(m.food) === savedRank(best.food),
  );
  // Duplicate copies of one food are not a choice worth asking about.
  if (tied.every((m) => sameNutrition(m.food, best.food))) {
    return { kind: "match", food: best.food };
  }
  return { kind: "choose", foods: tied.slice(0, 8).map((m) => m.food) };
}

/** Favorite, own or logged before: fine to log without asking again. */
export async function isSavedFood(
  userId: string,
  food: FoodListItem,
): Promise<boolean> {
  if (food.isFavorite || isOwnFood(food)) return true;
  const entry = await prisma.foodEntry.findFirst({
    where: { userId, foodId: food.id },
    select: { id: true },
  });
  return entry != null;
}

export async function searchUsda(query: string) {
  const { searchFdcFoods } = await import("@/lib/sources/usda-fdc");
  return searchFdcFoods(query);
}

export async function searchPackaged(query: string) {
  const { searchOffProducts } = await import("@/lib/sources/open-food-facts");
  return searchOffProducts(query);
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * USDA, then Open Food Facts when USDA has nothing, as in the app. Each step
 * returns null for "nothing"; one that fails becomes a warning.
 */
export async function usdaThenPackaged<T>(
  usda: () => Promise<T | null>,
  packaged: () => Promise<T | null>,
): Promise<{ found: T | null; warnings: string[] }> {
  const warnings: string[] = [];
  for (const [label, search] of [
    ["USDA", usda],
    ["Packaged food", packaged],
  ] as const) {
    try {
      const found = await search();
      if (found) return { found, warnings };
    } catch (err) {
      warnings.push(`${label} search unavailable: ${errorMessage(err)}`);
    }
  }
  return { found: null, warnings };
}

type OutsideFoods = {
  /** Best result with full nutrition. */
  best: NormalizedFood | null;
  alternatives: Array<{
    fdcId?: string;
    barcode?: string;
    name: string;
    brand: string | null;
    caloriesPer100g?: number | null;
  }>;
};

const ALTERNATIVES = 5;

export async function findOutsideFoods(
  query: string,
): Promise<OutsideFoods & { warnings: string[] }> {
  const nothing: OutsideFoods = { best: null, alternatives: [] };
  if (query.trim().length < 3) return { ...nothing, warnings: [] };

  const { found, warnings } = await usdaThenPackaged<OutsideFoods>(
    async () => {
      const hits = (await searchUsda(query)).slice(0, ALTERNATIVES + 1);
      if (!hits[0]) return null;
      const { fetchFdcFood } = await import("@/lib/sources/usda-fdc");
      const best = await fetchFdcFood(hits[0].fdcId);
      return {
        best,
        alternatives: (best ? hits.slice(1) : hits).map((hit) => ({
          fdcId: hit.fdcId,
          name: hit.displayName,
          brand: hit.brand,
          caloriesPer100g: hit.caloriesPer100g,
        })),
      };
    },
    async () => {
      const hits = (await searchPackaged(query)).slice(0, ALTERNATIVES + 1);
      if (!hits[0]) return null;
      const { openFoodFactsAdapter } = await import(
        "@/lib/sources/open-food-facts"
      );
      const best = await openFoodFactsAdapter.getByBarcode(hits[0].barcode);
      return { best, alternatives: best ? hits.slice(1) : hits };
    },
  );
  return { ...(found ?? nothing), warnings };
}
