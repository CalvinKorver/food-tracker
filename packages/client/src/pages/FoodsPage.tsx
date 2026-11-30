import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { matchesFoodQuery } from "@food-tracker/domain";
import type { FoodListItem } from "@food-tracker/contracts";
import { useApi } from "../config";
import {
  FoodRowSummary,
  FoodSearchInput,
  FoodTabPills,
  useFoodList,
} from "../components/foods/FoodListParts";
import { SwipeToDeleteRow } from "../components/ui/SwipeToDeleteRow";

type FoodsView = "all" | "favorites";

const FOODS_VIEWS = [
  ["all", "All"],
  ["favorites", "Favorites"],
] as const;

function EmptyBox({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-surface/60 px-4 py-10 text-center text-sm text-text-muted">
      {children}
    </div>
  );
}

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
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<FoodsView>("all");
  // Every food the user owns; Favorites and search both filter this list, so
  // switching views needs no extra request.
  const foods = useFoodList("custom");
  const trimmed = query.trim();
  const visible = useMemo(
    () =>
      (foods.data ?? []).filter(
        (f) =>
          (view === "all" || f.isFavorite) && matchesFoodQuery(f, trimmed),
      ),
    [foods.data, view, trimmed],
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
        <div className="flex flex-col gap-3">
          <FoodSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search your foods"
          />
          <FoodTabPills tabs={FOODS_VIEWS} value={view} onChange={setView} />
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
        <EmptyBox>No custom foods yet</EmptyBox>
      ) : visible.length === 0 ? (
        <EmptyBox>
          {trimmed
            ? view === "favorites"
              ? `No favorites match “${trimmed}”`
              : `No foods match “${trimmed}”`
            : "No favorites yet — tap ☆ on a food to add one."}
        </EmptyBox>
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
