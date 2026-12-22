import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { DEFAULT_MEAL_WINDOWS } from "@food-tracker/domain";
import { useAuth } from "../auth";
import { useApi } from "../config";
import {
  PageHeader,
  buttonClass,
  cardFrameClass,
} from "../components/ui/kit";

const ROWS = [
  { meal: "Breakfast", startName: "breakfastStart", endName: "breakfastEnd" },
  { meal: "Lunch", startName: "lunchStart", endName: "lunchEnd" },
  { meal: "Dinner", startName: "dinnerStart", endName: "dinnerEnd" },
] as const;

export function MealTimesPage() {
  const { user, refreshUser } = useAuth();
  const api = useApi();
  const initial = user?.mealWindows ?? DEFAULT_MEAL_WINDOWS;
  const [values, setValues] = useState({
    breakfastStart: initial.breakfast.start,
    breakfastEnd: initial.breakfast.end,
    lunchStart: initial.lunch.start,
    lunchEnd: initial.lunch.end,
    dinnerStart: initial.dinner.start,
    dinnerEnd: initial.dinner.end,
  });
  const [saved, setSaved] = useState(false);

  const save = useMutation({
    mutationFn: () => api.saveMealWindows(values),
    onSuccess: async () => {
      setSaved(true);
      await refreshUser();
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/more" title="Meal times" />
      <p className="px-1 text-body text-text-soft">
        Used to pre-select a meal when you add food. Times outside these windows
        count as snack.
      </p>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          save.mutate();
        }}
      >
        <div className={`${cardFrameClass} overflow-hidden`}>
          <div className="grid grid-cols-[1fr_5.5rem_5.5rem] gap-2 border-b border-border px-5 py-2.5 text-caption font-medium text-text-muted">
            <span>Meal</span>
            <span>Start</span>
            <span>End</span>
          </div>
          {ROWS.map(({ meal, startName, endName }) => (
            <div
              key={meal}
              className="grid grid-cols-[1fr_5.5rem_5.5rem] items-center gap-2 border-b border-border px-5 py-2.5 last:border-b-0"
            >
              <span className="text-body font-medium">{meal}</span>
              <input
                type="time"
                required
                value={values[startName]}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [startName]: e.target.value }))
                }
                className="w-full rounded-chip border border-border bg-chip px-1.5 py-1.5 text-body tabular-nums outline-none focus:border-accent"
              />
              <input
                type="time"
                required
                value={values[endName]}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [endName]: e.target.value }))
                }
                className="w-full rounded-chip border border-border bg-chip px-1.5 py-1.5 text-body tabular-nums outline-none focus:border-accent"
              />
            </div>
          ))}
        </div>
        {save.error ? (
          <p className="text-body text-danger">{(save.error as Error).message}</p>
        ) : null}
        {saved ? <p className="text-body text-text-muted">Meal times saved.</p> : null}
        <button
          type="submit"
          disabled={save.isPending}
          className={buttonClass()}
        >
          {save.isPending ? "Saving…" : "Save meal times"}
        </button>
      </form>
    </div>
  );
}
