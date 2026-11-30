import { useQuery } from "@tanstack/react-query";
import { formatNutrient } from "@food-tracker/domain";
import type { FoodListItem } from "@food-tracker/contracts";
import type { FoodsTab } from "../../api/client";
import { useApi } from "../../config";

/**
 * One food list from the API. The cache key is ["foods", tab], so any
 * mutation that invalidates ["foods"] refreshes every screen using it.
 */
export function useFoodList(tab: FoodsTab, options?: { enabled?: boolean }) {
  const api = useApi();
  return useQuery({
    queryKey: ["foods", tab],
    queryFn: () => api.listFoods({ tab }),
    enabled: options?.enabled ?? true,
  });
}

function sourceLabel(food: FoodListItem): string | null {
  switch (food.source) {
    case "recipe":
      return "Recipe";
    case "barcode":
      return "Scanned";
    default:
      return null;
  }
}

/** Name, brand, and "label · serving · kcal" for a food row. */
export function FoodRowSummary({ food }: { food: FoodListItem }) {
  const label = sourceLabel(food);
  const serving = `${formatNutrient(food.servingQty)} ${food.servingUnit}`;
  return (
    <>
      <div className="truncate font-medium">{food.name}</div>
      {food.source !== "recipe" && food.brand ? (
        <div className="truncate text-xs text-text-muted">{food.brand}</div>
      ) : null}
      <div className="mt-0.5 text-sm text-text-muted">
        {label ? `${label} · ` : ""}
        {serving} · {formatNutrient(food.calories)} kcal
      </div>
    </>
  );
}

export function FoodSearchInput({
  value,
  onChange,
  placeholder = "Search foods",
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative">
      <input
        type="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="off"
        className="w-full appearance-none rounded-xl border border-border bg-surface px-3 py-2.5 pr-10 text-[17px] text-text outline-none focus:border-accent [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-text-muted"
          aria-label="Clear search"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}

export function FoodTabPills<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly (readonly [T, string])[];
  value: T;
  onChange: (tab: T) => void;
}) {
  return (
    <div className="flex gap-2">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className="rounded-full px-3 py-1.5 text-sm font-medium"
          style={{
            background: value === id ? "var(--surface)" : "transparent",
            color: value === id ? "var(--text)" : "var(--text-muted)",
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
