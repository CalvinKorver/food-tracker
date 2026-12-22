import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatNutrient, matchesFoodQuery } from "@food-tracker/domain";
import type {
  FoodListItem,
  OffSearchHit,
  UsdaSearchHit,
} from "@food-tracker/contracts";
import { useApi } from "../../config";
import {
  FoodRowSummary,
  FoodSearchInput,
  useFoodList,
} from "./FoodListParts";
import {
  EmptyState,
  PillTabs,
  SectionHeader,
  SheetHeader,
  buttonClass,
  rowCardButtonClass,
} from "../ui/kit";

type FoodSearchSheetProps = {
  title?: string;
  onClose: () => void;
  onSelect: (food: FoodListItem) => void;
  onCreateCustom?: () => void;
};

type PickerTab = "favorites" | "recents" | "custom" | "all";

const PICKER_TABS = [
  ["favorites", "Favorites"],
  ["recents", "Recents"],
  ["custom", "Custom"],
  ["all", "All"],
] as const;

export function FoodSearchSheet({
  title = "Pick a food",
  onClose,
  onSelect,
  onCreateCustom,
}: FoodSearchSheetProps) {
  const api = useApi();
  const [tab, setTab] = useState<PickerTab>("favorites");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [offEnabled, setOffEnabled] = useState(false);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    setOffEnabled(false);
  }, [debouncedQuery]);

  // Only the selected tab's list loads. "custom" shares the Foods page's
  // cache, which also holds recipes and scans; this tab keeps only foods
  // entered by hand.
  const list = useFoodList(tab);

  const trimmed = query.trim();
  const usda = useQuery({
    queryKey: ["usda", debouncedQuery],
    queryFn: () => api.searchUsda(debouncedQuery),
    enabled: debouncedQuery.length >= 3,
  });

  useEffect(() => {
    if (
      debouncedQuery.length >= 3 &&
      usda.isSuccess &&
      (usda.data?.foods.length ?? 0) === 0
    ) {
      setOffEnabled(true);
    }
  }, [debouncedQuery, usda.isSuccess, usda.data?.foods.length]);

  const off = useQuery({
    queryKey: ["off", debouncedQuery],
    queryFn: () => api.searchOff(debouncedQuery),
    enabled: offEnabled && debouncedQuery.length >= 3,
  });

  const filtered = useMemo(() => {
    const foods = list.data ?? [];
    const inTab =
      tab === "custom" ? foods.filter((f) => f.source === "custom") : foods;
    return inTab.filter((f) => matchesFoodQuery(f, trimmed));
  }, [tab, list.data, trimmed]);

  const selectUsda = useMutation({
    mutationFn: (fdcId: string) => api.selectUsda(fdcId),
    onSuccess: (result) => {
      setError(null);
      onSelect(result.food);
    },
    onError: (err: Error) => setError(err.message),
  });

  const selectOff = useMutation({
    mutationFn: (barcode: string) => api.lookupBarcode(barcode),
    onSuccess: (result) => {
      setError(null);
      onSelect(result.food);
    },
    onError: (err: Error) => setError(err.message),
  });

  const selectingRemote = selectUsda.isPending || selectOff.isPending;
  const showOffButton =
    trimmed.length >= 3 &&
    usda.isSuccess &&
    (usda.data?.foods.length ?? 0) > 0 &&
    !offEnabled;
  const listLoading = list.isLoading;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SheetHeader leftLabel="Close" onLeft={onClose} title={title} />

      <div className="px-4">
        <FoodSearchInput value={query} onChange={setQuery} autoFocus />
        <div className="mt-3">
          <PillTabs tabs={PICKER_TABS} value={tab} onChange={setTab} />
        </div>
      </div>

      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-1.5 overflow-auto px-4 pb-4">
        {listLoading ? (
          <p className="py-2 text-body text-text-muted">Loading foods…</p>
        ) : filtered.length === 0 && trimmed.length < 3 ? (
          <EmptyState>
            {tab === "favorites"
              ? "No favorites yet. Star foods on the Foods page to pin them here."
              : tab === "custom"
                ? "No custom foods yet. Create one below."
                : "No foods here yet. Search USDA below, or create a custom food."}
          </EmptyState>
        ) : (
          filtered.map((food) => (
            <button
              key={food.id}
              type="button"
              onClick={() => onSelect(food)}
              className={rowCardButtonClass}
            >
              <FoodRowSummary food={food} />
            </button>
          ))
        )}

        {trimmed.length >= 3 ? (
          <div className="mt-3 flex flex-col gap-1.5">
            <SectionHeader title="USDA" />
            {usda.isLoading ? (
              <p className="text-body text-text-muted">Searching USDA…</p>
            ) : usda.isError ? (
              <p className="text-body text-danger">
                {(usda.error as Error).message}
              </p>
            ) : (usda.data?.foods.length ?? 0) === 0 ? (
              <EmptyState>No USDA matches</EmptyState>
            ) : (
              usda.data?.foods.map((hit: UsdaSearchHit) => (
                <button
                  key={hit.fdcId}
                  type="button"
                  disabled={selectingRemote}
                  onClick={() => selectUsda.mutate(hit.fdcId)}
                  className={rowCardButtonClass}
                >
                  <span className="block min-w-0">
                    <div className="truncate font-medium">{hit.displayName}</div>
                    <div className="truncate text-caption text-text-muted">
                      {hit.brand ?? hit.dataType ?? "USDA"}
                      {hit.caloriesPer100g != null
                        ? ` · ${formatNutrient(hit.caloriesPer100g)} kcal/100g`
                        : ""}
                    </div>
                  </span>
                </button>
              ))
            )}

            {showOffButton ? (
              <button
                type="button"
                className={`${buttonClass("secondary", "md")} mt-2 w-full`}
                onClick={() => setOffEnabled(true)}
              >
                Search packaged foods (Open Food Facts)
              </button>
            ) : null}

            {offEnabled ? (
              <div className="mt-3 flex flex-col gap-1.5">
                <SectionHeader title="Open Food Facts" />
                {off.isLoading ? (
                  <p className="text-body text-text-muted">
                    Searching packaged foods…
                  </p>
                ) : off.isError ? (
                  <p className="text-body text-danger">
                    {(off.error as Error).message}
                  </p>
                ) : (off.data?.foods.length ?? 0) === 0 ? (
                  <EmptyState>No packaged matches</EmptyState>
                ) : (
                  off.data?.foods.map((hit: OffSearchHit) => (
                    <button
                      key={hit.barcode}
                      type="button"
                      disabled={selectingRemote}
                      onClick={() => selectOff.mutate(hit.barcode)}
                      className={rowCardButtonClass}
                    >
                      <span className="block min-w-0">
                        <div className="truncate font-medium">{hit.name}</div>
                        <div className="truncate text-caption text-text-muted">
                          {hit.brand ?? "Open Food Facts"}
                        </div>
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {onCreateCustom ? (
        <div className="border-t border-border p-4">
          <button
            type="button"
            onClick={onCreateCustom}
            className="flex w-full items-center justify-center rounded-row border border-dashed border-border py-3 text-body font-medium text-accent-ink"
          >
            + Create custom food
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="px-4 pb-4 text-body text-danger">{error}</p>
      ) : null}
    </div>
  );
}
