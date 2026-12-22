import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { macroCalories, macroPercents } from "@food-tracker/domain";
import { useAuth } from "../auth";
import { useApi } from "../config";
import {
  PageHeader,
  TextField,
  buttonClass,
  cardClass,
} from "../components/ui/kit";

function Field({
  label,
  value,
  onChange,
  unit,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit: string;
}) {
  return (
    <TextField
      label={label}
      suffix={unit}
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="tabular-nums"
    />
  );
}

function numOrEmpty(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  return String(n);
}

export function GoalsPage() {
  const { user, refreshUser } = useAuth();
  const api = useApi();
  const queryClient = useQueryClient();
  const initial = user?.goals ?? null;
  const [calorieGoal, setCalorieGoal] = useState(numOrEmpty(initial?.calorieGoal));
  const [proteinGoalG, setProteinGoalG] = useState(numOrEmpty(initial?.proteinGoalG));
  const [carbsGoalG, setCarbsGoalG] = useState(numOrEmpty(initial?.carbsGoalG));
  const [fatGoalG, setFatGoalG] = useState(numOrEmpty(initial?.fatGoalG));
  const [saved, setSaved] = useState(false);

  const preview = useMemo(() => {
    const cal = Number(calorieGoal);
    const p = Number(proteinGoalG);
    const c = Number(carbsGoalG);
    const f = Number(fatGoalG);
    if (![cal, p, c, f].every((n) => Number.isFinite(n) && n >= 0) || !(cal > 0)) {
      return null;
    }
    return { macros: macroCalories(p, c, f), pct: macroPercents(cal, p, c, f) };
  }, [calorieGoal, proteinGoalG, carbsGoalG, fatGoalG]);

  const save = useMutation({
    mutationFn: () =>
      api.saveGoals({
        calorieGoal: Number(calorieGoal),
        proteinGoalG: Number(proteinGoalG),
        carbsGoalG: Number(carbsGoalG),
        fatGoalG: Number(fatGoalG),
      }),
    onSuccess: async () => {
      setSaved(true);
      await Promise.all([
        refreshUser(),
        queryClient.invalidateQueries({ queryKey: ["discover"] }),
      ]);
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/more" title="Goals" />
      <p className="px-1 text-body text-text-soft">
        Set daily calorie and macro targets. Macro calories should add up to your
        calorie goal.
      </p>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          save.mutate();
        }}
      >
        <section className={`${cardClass} flex flex-col gap-3`}>
          <Field label="Daily calories" value={calorieGoal} onChange={setCalorieGoal} unit="kcal" />
          <Field label="Protein" value={proteinGoalG} onChange={setProteinGoalG} unit="g" />
          <Field label="Carbs" value={carbsGoalG} onChange={setCarbsGoalG} unit="g" />
          <Field label="Fat" value={fatGoalG} onChange={setFatGoalG} unit="g" />
          {preview ? (
            <p className="text-caption text-text-muted">
              Macros = {Math.round(preview.macros)} kcal (
              {Math.round(preview.pct.proteinPct)}% /{" "}
              {Math.round(preview.pct.carbsPct)}% / {Math.round(preview.pct.fatPct)}%)
            </p>
          ) : (
            <p className="text-caption text-text-muted">
              Enter calories and grams so macros add up to ~100% of calories.
            </p>
          )}
        </section>
        {save.error ? (
          <p className="text-body text-danger">{(save.error as Error).message}</p>
        ) : null}
        {saved ? <p className="text-body text-text-muted">Goals saved.</p> : null}
        <button
          type="submit"
          disabled={save.isPending}
          className={buttonClass()}
        >
          {save.isPending ? "Saving…" : "Save goals"}
        </button>
      </form>
    </div>
  );
}
