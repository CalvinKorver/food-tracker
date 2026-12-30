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
import { StarButton } from "../components/foods/FavoriteButton";
import { SwipeToDeleteRow } from "../components/ui/SwipeToDeleteRow";
import {
  EmptyState,
  PillTabs,
  ErrorBanner,
  PageHeader,
  buttonClass,
} from "../components/ui/kit";

type FoodsView = "all" | "favorites" | "scanned";

const VIEWS: Record<
  FoodsView,
  {
    label: string;
    noun: string;
    empty: string;
    includes: (food: FoodListItem) => boolean;
  }
> = {
  all: {
    label: "All",
    noun: "foods",
    empty: "No custom foods yet",
    includes: () => true,
  },
  favorites: {
    label: "Favorites",
    noun: "favorites",
    empty: "No favorites yet — tap ☆ on a food to add one.",
    includes: (food) => food.isFavorite,
  },
  scanned: {
    label: "Scanned",
    noun: "scanned foods",
    empty: "No scanned foods yet — scan a barcode to add one.",
    includes: (food) => food.source === "barcode",
  },
};

const VIEW_TABS = (Object.keys(VIEWS) as FoodsView[]).map(
  (view) => [view, VIEWS[view].label] as const,
);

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
        <StarButton
          isFavorite={food.isFavorite}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            fav.mutate();
          }}
          className="absolute right-0.5 top-1/2 z-10 -translate-y-1/2 text-heading"
        />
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
        (f) => VIEWS[view].includes(f) && matchesFoodQuery(f, trimmed),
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
          <PillTabs tabs={VIEW_TABS} value={view} onChange={setView} />
        </div>
      ) : null}

      {deleteError ? (
        <ErrorBanner>{deleteError}</ErrorBanner>
      ) : null}

      {foods.isLoading ? (
        <p className="text-body text-text-muted">Loading foods…</p>
      ) : !hasFoods ? (
        <EmptyState>{VIEWS.all.empty}</EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState>
          {trimmed
            ? `No ${VIEWS[view].noun} match “${trimmed}”`
            : VIEWS[view].empty}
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
