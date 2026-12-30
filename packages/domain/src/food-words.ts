export type PrepGroup = {
  id: string;
  /** Words that count as saying this prep in the query. */
  queryWords: string[];
  /** Exact prep words that score the full literal bonus. */
  literal: string[];
  /** USDA wording that should rank under the literal, above raw. */
  synonyms: string[];
};

/** Preparations that make the same ingredient a different food to log. */
export const PREP_GROUPS: PrepGroup[] = [
  {
    id: "grilled",
    queryWords: ["grilled", "broiled", "barbecued", "barbecue", "bbq"],
    literal: ["grilled"],
    synonyms: ["broiled", "barbecued", "barbecue", "bbq"],
  },
  {
    id: "baked",
    queryWords: ["baked", "roasted"],
    literal: ["baked", "roasted"],
    synonyms: [],
  },
  {
    id: "fried",
    queryWords: ["fried"],
    literal: ["fried"],
    synonyms: [],
  },
  {
    id: "steamed",
    queryWords: ["steamed"],
    literal: ["steamed"],
    synonyms: [],
  },
  {
    id: "boiled",
    queryWords: ["boiled"],
    literal: ["boiled"],
    synonyms: [],
  },
  {
    id: "raw",
    queryWords: ["raw"],
    literal: ["raw"],
    synonyms: [],
  },
];

/** "eggs" and "egg", "berries" and "berry", "cookies" and "cookie" agree. */
export function singularWord(word: string): string {
  if (word.length <= 3) return word === "pie" ? "py" : word;
  if (/ies?$/.test(word)) return word.replace(/ies?$/, "y");
  if (/(ch|sh|ss|x|o)es$/.test(word)) return word.slice(0, -2);
  if (/s$/.test(word) && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Lowercase singular words, without accents or punctuation. */
export function foodWords(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/\bhardboiled\b/g, "hard boiled")
    .split(/[^\p{L}\p{N}%]+/u)
    .filter(Boolean)
    .map(singularWord);
}
