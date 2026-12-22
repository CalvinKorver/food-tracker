import { useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  calorieHeadline,
  formatNutrient,
  formatQuantityLabel,
  goalPercent,
  isMealType,
  type MealType,
} from "@food-tracker/domain";
import type {
  DayTotals,
  DiaryDayDto,
  DiaryEntryDto,
  FoodListItem,
  UserGoals,
} from "@food-tracker/contracts";
import { useAuth } from "../auth";
import { useApi } from "../config";
import { AddFoodSheet } from "../components/foods/AddFoodSheet";
import { CalorieNagConcedeModal } from "../components/foods/CalorieNagConcedeModal";
import { SwipeToDeleteRow } from "../components/ui/SwipeToDeleteRow";
import {
  Chip,
  EmptyState,
  ErrorBanner,
  Icon,
  IconButton,
  SectionHeader,
  cardClass,
  linkActionClass,
  tintClass,
} from "../components/ui/kit";

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function shortDate(dateKey: string) {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

const MACROS = [
  { key: "protein", label: "Protein", tint: "sage" },
  { key: "carbs", label: "Net carbs", tint: "butter" },
  { key: "fat", label: "Fat", tint: "lavender" },
] as const;

function DaySummaryCard({
  day,
  totals,
  goals,
  name,
}: {
  day: DiaryDayDto;
  totals: DayTotals;
  goals: UserGoals | null;
  name: string | null;
}) {
  const calorieGoal = goals?.calorieGoal;
  const energyPercent = goalPercent(totals.calories, calorieGoal);
  const headline = calorieHeadline(totals.calories, calorieGoal);
  const macros = {
    protein: { current: totals.proteinG, goal: goals?.proteinGoalG },
    carbs: { current: totals.netCarbsG, goal: goals?.carbsGoalG },
    fat: { current: totals.fatG, goal: goals?.fatGoalG },
  };

  return (
    <section className={cardClass}>
      <div className="flex items-center justify-between gap-3 text-body text-text-soft">
        <p className="min-w-0 truncate">
          {day.isToday ? (
            <>
              {greeting(new Date().getHours())}
              {name ? (
                <>
                  , <span className="font-semibold text-text">{name}</span>
                </>
              ) : null}
            </>
          ) : (
            <span className="font-semibold text-text">Daily summary</span>
          )}
        </p>
        <Chip>{shortDate(day.dateKey)}</Chip>
      </div>

      <h2 className="mt-3 mb-4 text-display font-semibold tracking-tight">
        {headline.primary}{" "}
        <span className="font-normal text-text-soft">{headline.secondary}</span>
      </h2>

      <div className="mb-2 flex items-center justify-between text-body font-semibold">
        <span>Energy</span>
        <Chip>{energyPercent}%</Chip>
      </div>
      <progress
        className="striped-progress"
        value={calorieGoal ? Math.min(totals.calories, calorieGoal) : 0}
        max={calorieGoal || 1}
        aria-label={`Energy ${energyPercent}%`}
      />

      <ul className="mt-3.5 grid grid-cols-3 gap-2">
        {MACROS.map((macro) => {
          const { current, goal } = macros[macro.key];
          const hasGoal = goal != null && goal > 0;
          const percent = goalPercent(current, goal);
          return (
            <li
              key={macro.key}
              className={`rounded-row border p-2.5 text-caption ${tintClass(macro.tint)}`}
            >
              {macro.label}
              <p className="mt-0.5 mb-1.5 tabular-nums">
                <span className="text-heading font-semibold">
                  {formatNutrient(current)}
                </span>{" "}
                / {hasGoal ? formatNutrient(goal!) : "—"}g
              </p>
              <progress
                className={`nutrient-progress nutrient-progress--${macro.key}`}
                value={hasGoal ? current : 0}
                max={hasGoal ? goal : 1}
                aria-label={`${macro.label} ${percent}%`}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EntryRow({
  entry,
  dateKey,
  onEdit,
}: {
  entry: DiaryEntryDto;
  dateKey: string;
  onEdit: (entry: DiaryEntryDto) => void;
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const del = useMutation({
    mutationFn: () => api.deleteEntry(entry.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["diary", dateKey] }),
        queryClient.invalidateQueries({ queryKey: ["discover"] }),
      ]);
    },
  });

  return (
    <SwipeToDeleteRow
      onDelete={() => del.mutateAsync()}
      onEdit={() => onEdit(entry)}
      disabled={del.isPending}
      className="rounded-row border border-border"
    >
      <div className="flex items-baseline gap-2 px-3.5 py-2.5 text-body leading-5">
        <span className="min-w-0 flex-1 truncate font-medium text-text">
          {entry.foodNameSnapshot}
        </span>
        <span className="max-w-[35%] shrink-0 truncate text-caption text-text-muted">
          {formatQuantityLabel(entry.quantityValue, entry.quantityUnit)}
        </span>
        <div className="w-16 shrink-0 text-right tabular-nums">
          {Math.ceil(entry.caloriesSnapshot)} cal
        </div>
      </div>
    </SwipeToDeleteRow>
  );
}

export function DiaryPage() {
  const { date = "today" } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const api = useApi();
  const { user } = useAuth();
  const [editingEntry, setEditingEntry] = useState<DiaryEntryDto | null>(null);
  const add = search.get("add");
  const addMeal: MealType | null =
    editingEntry
      ? null
      : add && isMealType(add)
        ? add
        : add
          ? "snack"
          : null;
  const foodId = search.get("foodId");
  const selectedFood = (
    location.state as { selectedFood?: FoodListItem } | null
  )?.selectedFood;
  const initialFood =
    selectedFood && (!foodId || selectedFood.id === foodId)
      ? selectedFood
      : null;
  const nagConceded = search.get("nagConceded") === "1";

  const diary = useQuery({
    queryKey: ["diary", date],
    queryFn: () => api.getDiary(date),
  });

  if (diary.isError) {
    const message = (diary.error as Error).message;
    if (/invalid date/i.test(message)) return <Navigate to="/diary/today" replace />;
  }

  const day = diary.data;
  const calorieNag =
    user && day
      ? {
          enabled: user.calorieNagEnabled,
          dayCalories: day.totals.calories,
          dayProteinG: day.totals.proteinG,
          dayFatG: day.totals.fatG,
          calorieGoal: user.goals?.calorieGoal ?? null,
          proteinGoalG: user.goals?.proteinGoalG ?? null,
          fatGoalG: user.goals?.fatGoalG ?? null,
        }
      : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <IconButton label="Previous day" to={`/diary/${day?.prevKey ?? "today"}`}>
          <Icon name="back" />
        </IconButton>
        <h1 className="min-w-[8rem] text-center text-heading font-semibold">
          {day?.label ?? "Diary"}
        </h1>
        <IconButton label="Next day" to={`/diary/${day?.nextKey ?? "today"}`}>
          <Icon name="forward" />
        </IconButton>
      </header>

      {diary.isLoading ? (
        <p className="text-body text-text-muted">Loading diary…</p>
      ) : diary.isError ? (
        <ErrorBanner>
          {(diary.error as Error).message || "Could not load diary."}
        </ErrorBanner>
      ) : day ? (
        <>
          <DaySummaryCard
            day={day}
            totals={day.totals}
            goals={user?.goals ?? null}
            name={user?.displayName.split(" ")[0] || null}
          />
          <div className="space-y-5">
            {day.meals.map((group) => {
              const mealCalories = group.entries.reduce(
                (sum, entry) => sum + entry.caloriesSnapshot,
                0,
              );
              return (
                <section key={group.meal}>
                  <SectionHeader
                    title={group.label}
                    meta={
                      mealCalories > 0
                        ? `${Math.ceil(mealCalories)} kcal`
                        : undefined
                    }
                    action={
                      <Link
                        to={`/diary/${date}?add=${group.meal}`}
                        className={linkActionClass}
                        aria-label={`Add food to ${group.label}`}
                      >
                        Add
                      </Link>
                    }
                  />
                  {group.entries.length === 0 ? (
                    <EmptyState>No foods logged</EmptyState>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {group.entries.map((entry) => (
                        <EntryRow
                          key={entry.id}
                          entry={entry}
                          dateKey={date}
                          onEdit={setEditingEntry}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      ) : null}

      {editingEntry ? (
        <AddFoodSheet
          dateKey={date}
          loggedOnKey={day?.dateKey ?? date}
          meal={editingEntry.meal}
          editEntry={editingEntry}
          onClose={() => setEditingEntry(null)}
          onCreatedCustom={() => undefined}
        />
      ) : addMeal ? (
        <AddFoodSheet
          dateKey={date}
          loggedOnKey={day?.dateKey ?? date}
          meal={addMeal}
          initialFoodId={foodId}
          initialFood={initialFood}
          calorieNag={calorieNag}
          onClose={(opts) =>
            navigate(
              opts?.nagConceded
                ? `/diary/${date}?nagConceded=1`
                : `/diary/${date}`,
              { replace: true },
            )
          }
          onCreatedCustom={() =>
            navigate("/foods/new", {
              state: { returnTo: `/diary/${date}?add=${addMeal}` },
            })
          }
        />
      ) : null}
      {!addMeal && !editingEntry && nagConceded ? (
        <CalorieNagConcedeModal
          onDismiss={() => navigate(`/diary/${date}`, { replace: true })}
        />
      ) : null}
    </div>
  );
}
