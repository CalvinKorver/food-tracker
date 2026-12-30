import { PREP_GROUPS, foodWords } from "./food-words";

/**
 * How well a saved food answers a spoken food name.
 * - exact: same food and preparation
 * - close: same food; a preparation or size word is missing on one side
 * - possible: same kind of food, but with extra describing words
 *   ("Peanut butter" for "butter"), so it needs a person's or model's judgment
 */
export type FoodMatchLevel = "exact" | "close" | "possible";

/** Preparations beyond the ones USDA search ranks on. */
const EXTRA_PREPS = [
  ["scrambled"],
  ["poached"],
  ["braised", "stewed"],
  ["smoked"],
  ["dried", "dehydrated"],
  ["mashed"],
  ["pickled"],
];

const PREP_BY_WORD = new Map<string, string>();
for (const group of PREP_GROUPS) {
  for (const word of group.queryWords) PREP_BY_WORD.set(word, group.id);
}
for (const words of EXTRA_PREPS) {
  for (const word of words) PREP_BY_WORD.set(word, words[0]!);
}

const STOP_WORDS = new Set(["a", "an", "the", "of", "and", "or", "my", "some"]);

/** Words that describe a food without making it a different one. */
const NEUTRAL_WORDS = new Set(
  foodWords(
    "whole large medium small extra jumbo fresh cooked hard soft plain regular organic natural boneless skinless",
  ),
);

type ParsedName = {
  all: Set<string>;
  food: Set<string>;
  preps: Set<string>;
  neutral: Set<string>;
};

function parseName(text: string): ParsedName {
  // "cooked from raw" is a cooked food.
  const words = foodWords(text.replace(/\bfrom raw\b/gi, "")).filter(
    (w) => !STOP_WORDS.has(w),
  );
  const food = new Set<string>();
  const preps = new Set<string>();
  const neutral = new Set<string>();
  for (const word of words) {
    const prep = PREP_BY_WORD.get(word);
    if (prep) preps.add(prep);
    else if (NEUTRAL_WORDS.has(word)) neutral.add(word);
    else food.add(word);
  }
  return { all: new Set(words), food, preps, neutral };
}

/** "Egg salad with dill, chilled" is a salad: last food word of its first part. */
function headWord(name: string, ignore: Set<string>): string | null {
  const first = name.split(/[,(]|\s(?:with|from|in|w\/)\s|\s[-–—]\s/i)[0] ?? "";
  const words = [...parseName(first).food].filter((w) => !ignore.has(w));
  return words.at(-1) ?? null;
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((v) => b.has(v));
}

export function matchFoodName(
  food: { name: string; brand?: string | null },
  query: string,
): FoodMatchLevel | null {
  const wanted = parseName(query);
  if (wanted.food.size === 0) return null;

  const name = parseName(food.name);
  const brand = new Set(foodWords(food.brand ?? ""));
  for (const word of wanted.food) {
    if (!name.food.has(word) && !brand.has(word)) return null;
  }

  if (wanted.preps.size > 0 && name.preps.size > 0) {
    if (![...wanted.preps].some((p) => name.preps.has(p))) return null;
  }
  if (wanted.all.has("cooked") && name.preps.has("raw")) return null;
  if (wanted.preps.has("raw") && name.all.has("cooked")) return null;

  // Brand words inside the name ("Fage Greek Yogurt") don't change the food.
  const ignorable = new Set([...brand].filter((w) => !wanted.food.has(w)));
  const head = headWord(food.name, ignorable);
  const extras = [...name.food].filter(
    (w) => !wanted.food.has(w) && !ignorable.has(w),
  );
  // Only the brand was named ("fage"): any of its foods could be meant.
  if (![...wanted.food].some((w) => name.food.has(w))) return "possible";
  if (head && !wanted.food.has(head)) return null;
  if (extras.length > 0) return "possible";

  const missingNeutral = [...wanted.neutral].some((w) => !name.neutral.has(w));
  if (!sameSet(wanted.preps, name.preps) || missingNeutral) return "close";
  return "exact";
}
