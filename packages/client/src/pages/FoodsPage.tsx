import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatNutrient, matchesFoodQuery } from "@food-tracker/domain";
import type { FoodListItem } from "@food-tracker/contracts";
import { useApi } from "../config";
import { SwipeToDeleteRow } from "../components/ui/SwipeToDeleteRow";

function FoodRow({
  food,
  onDeleteError,
}: {
  food: FoodListItem;
  onDeleteError: (message: string | null) => void;
}) {
  const api = useApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const del = useMutation({
    mutationFn: () => api.deleteCustomFood(food.id),
    onMutate: () => onDeleteError(null),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["foods"] }),
    onError: (err: Error) => onDeleteError(err.message),
  });
  const fav = useMutation({
    mutationFn: () => api.toggleFavorite(food.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["foods"] }),
  });
  const serving = `${formatNutrient(food.servingQty)} ${food.servingUnit}`;
  const isRecipe = food.source === "recipe";
  const isScanned = food.source === "barcode";
  const editPath = isRecipe
    ? `/foods/recipes/${food.id}/edit`
    : `/foods/${food.id}/edit`;

  return (
    <SwipeToDeleteRow
      className="border-b border-border last:border-b-0"
      onEdit={() => navigate(editPath)}
      onDelete={() => del.mutateAsync()}
      disabled={del.isPending}
    >
      <div className="relative bg-surface">
        <Link
          to={editPath}
          className="block min-w-0 px-4 py-3 pr-14 hover:bg-surface-hover"
        >
          <div className="truncate font-medium">{food.name}</div>
          {!isRecipe && food.brand ? (
            <div className="truncate text-xs text-text-muted">{food.brand}</div>
          ) : null}
          <div className="mt-0.5 text-sm text-text-muted">
            {isRecipe
              ? `Recipe · ${serving}`
              : isScanned
                ? `Scanned · ${serving}`
                : serving}{" "}
            ·{" "}
            {formatNutrient(food.calories)} kcal
          </div>
        </Link>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            fav.mutate();
          }}
          className="absolute right-1 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-lg"
          aria-label={food.isFavorite ? "Remove favorite" : "Add favorite"}
        >
          <span
            style={{
              color: food.isFavorite ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            {food.isFavorite ? "★" : "☆"}
          </span>
        </button>
      </div>
    </SwipeToDeleteRow>
  );
}

export function FoodsPage() {
  const api = useApi();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const foods = useQuery({
    queryKey: ["foods", "custom"],
    queryFn: () => api.listFoods({ tab: "custom" }),
  });
  const trimmed = query.trim();
  // Search only the user's saved foods, already loaded for this page.
  const visible = useMemo(
    () => (foods.data ?? []).filter((f) => matchesFoodQuery(f, trimmed)),
    [foods.data, trimmed],
  );
  const hasFoods = (foods.data?.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4 pt-1">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight">Foods</h1>
        <div className="flex gap-2">
          <Link
            to="/foods/new"
            className="rounded-full bg-accent px-3 py-1.5 text-sm font-semibold text-white"
          >
            Custom
          </Link>
          <Link
            to="/foods/recipes/new"
            className="rounded-full bg-accent px-3 py-1.5 text-sm font-semibold text-white"
          >
            Recipe
          </Link>
        </div>
      </header>

      {hasFoods ? (
        <div className="relative">
          <input
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            placeholder="Search your foods"
            aria-label="Search your foods"
            autoComplete="off"
            autoCorrect="off"
            className="w-full appearance-none rounded-xl border border-border bg-surface px-3 py-2.5 pr-10 text-[17px] text-text outline-none focus:border-accent [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-text-muted"
              aria-label="Clear search"
            >
              ✕
            </button>
          ) : null}
        </div>
      ) : null}

      {deleteError ? (
        <p className="rounded-xl bg-danger/15 px-3 py-2 text-sm text-danger">
          {deleteError}
        </p>
      ) : null}

      {foods.isLoading ? (
        <p className="text-sm text-text-muted">Loading foods…</p>
      ) : !hasFoods ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/60 px-4 py-10 text-center text-sm text-text-muted">
          No custom foods yet
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface/60 px-4 py-10 text-center text-sm text-text-muted">
          No foods match “{trimmed}”
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl bg-surface">
          {visible.map((food) => (
            <FoodRow
              key={food.id}
              food={food}
              onDeleteError={setDeleteError}
            />
          ))}
        </div>
      )}
    </div>
  );
}
