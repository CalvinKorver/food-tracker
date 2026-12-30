import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FoodListItem } from "@food-tracker/contracts";
import { useApi } from "../../config";

/**
 * Star for a single food held outside the food lists (e.g. just scanned). It
 * keeps its own state, so give it `key={food.id}` when the food can change.
 */
export function FavoriteButton({
  food,
  onError,
}: {
  food: FoodListItem;
  onError: (message: string | null) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(food.isFavorite);
  const toggle = useMutation({
    mutationFn: () => api.toggleFavorite(food.id),
    onMutate: () => onError(null),
    onSuccess: (result) => {
      setSaved(result.isFavorite);
      void queryClient.invalidateQueries({ queryKey: ["foods"] });
    },
    onError: (err: Error) => onError(err.message),
  });
  // Fill the star on tap; a failed save falls back to the last saved state.
  const isFavorite = toggle.isPending ? !saved : saved;

  return (
    <button
      type="button"
      disabled={toggle.isPending}
      onClick={() => toggle.mutate()}
      className="-my-2 -mr-2 flex h-11 w-11 items-center justify-center text-title"
      aria-label={isFavorite ? "Remove favorite" : "Add favorite"}
      aria-pressed={isFavorite}
    >
      <span
        style={{ color: isFavorite ? "var(--accent)" : "var(--text-muted)" }}
      >
        {isFavorite ? "★" : "☆"}
      </span>
    </button>
  );
}
