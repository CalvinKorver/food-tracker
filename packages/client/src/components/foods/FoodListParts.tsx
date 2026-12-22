import { useQuery } from "@tanstack/react-query";
import { formatNutrient } from "@food-tracker/domain";
import type { FoodListItem } from "@food-tracker/contracts";
import type { FoodsTab } from "../../api/client";
import { useApi } from "../../config";
import { Chip, inputClass } from "../ui/kit";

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

/** Two compact lines: name (+ Recipe/Scanned chip), then brand · serving · kcal. */
export function FoodRowSummary({ food }: { food: FoodListItem }) {
  const label = sourceLabel(food);
  const serving = `${formatNutrient(food.servingQty)} ${food.servingUnit}`;
  const brand = food.source !== "recipe" ? food.brand : null;
  return (
    <span className="block min-w-0">
      <span className="flex items-center gap-2">
        <span className="truncate font-medium">{food.name}</span>
        {label ? (
          <Chip tint={food.source === "recipe" ? "lavender" : "sage"}>
            {label}
          </Chip>
        ) : null}
      </span>
      <span className="block truncate text-caption text-text-muted">
        {brand ? `${brand} · ` : ""}
        {serving} · {formatNutrient(food.calories)} kcal
      </span>
    </span>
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
        className={`${inputClass} appearance-none pr-10 [&::-webkit-search-cancel-button]:hidden`}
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
