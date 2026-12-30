import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { matchesFoodQuery } from "@food-tracker/domain";
import type { FoodListItem } from "@food-tracker/contracts";
import { useApi } from "../config";
import {
  FoodRowSummary,
  FoodSearchInput,
  useFoodList,
} from "../components/foods/FoodListParts";
import { SwipeToDeleteRow } from "../components/ui/SwipeToDeleteRow";
import {
  EmptyState,
  PillTabs,
  ErrorBanner,
  PageHeader,
  buttonClass,
} from "../components/ui/kit";

type FoodsView = "all" | "favorites" | "scanned";

const FOODS_VIEWS = [
  ["all", "All"],
  ["favorites", "Favorites"],
  ["scanned", "Scanned"],
] as const;

const VIEW_FILTERS: Record<FoodsView, (food: FoodListItem) => boolean> = {
  all: () => true,
  favorites: (food) => food.isFavorite,
  scanned: (food) => food.source === "barcode",
};

const NOUNS: Record<FoodsView, string> = {
  all: "foods",
  favorites: "favorites",
  scanned: "scanned foods",
};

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
  const isRecipe = food.source === "recipe";
  const editPath = isRecipe
    ? `/foods/recipes/${food.id}/edit`
    : `/foods/${food.id}/edit`;

  return (
    <SwipeToDeleteRow
      onEdit={() => navigate(editPath)}
      onDelete={() => del.mutateAsync()}
      disabled={del.isPending}
    >
      <div className="relative">
        <Link
          to={editPath}
          className="block min-w-0 px-3.5 py-2 pr-12 text-body leading-5 hover:bg-surface-hover"
        >
          <FoodRowSummary food={food} />
        </Link>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            fav.mutate();
          }}
          className="absolute right-0.5 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-heading"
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
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<FoodsView>("all");
  // Every food the user owns; the views and search all filter this list, so
  // switching views needs no extra request.
  const foods = useFoodList("custom");
  const trimmed = query.trim();
  const visible = useMemo(
    () =>
      (foods.data ?? []).filter(
        (f) => VIEW_FILTERS[view](f) && matchesFoodQuery(f, trimmed),
      ),
    [foods.data, view, trimmed],
  );
  const hasFoods = (foods.data?.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Foods"
        actions={
          <>
            <Link to="/foods/new" className={buttonClass("secondary", "md")}>
              + Food
            </Link>
            <Link
              to="/foods/recipes/new"
              className={buttonClass("secondary", "md")}
            >
              + Recipe
            </Link>
          </>
        }
      />

      {hasFoods ? (
        <div className="flex flex-col gap-3">
          <FoodSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search your foods"
          />
          <PillTabs tabs={FOODS_VIEWS} value={view} onChange={setView} />
        </div>
      ) : null}

      {deleteError ? (
        <ErrorBanner>{deleteError}</ErrorBanner>
      ) : null}

      {foods.isLoading ? (
        <p className="text-body text-text-muted">Loading foods…</p>
      ) : !hasFoods ? (
        <EmptyState>No custom foods yet</EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState>
          {trimmed
            ? `No ${NOUNS[view]} match “${trimmed}”`
            : view === "favorites"
              ? "No favorites yet — tap ☆ on a food to add one."
              : "No scanned foods yet — scan a barcode to add one."}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-1.5">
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
