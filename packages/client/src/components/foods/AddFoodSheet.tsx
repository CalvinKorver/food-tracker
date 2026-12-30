import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  formatNutrient,
  formatQuantityLabel,
  mealLabel,
  modeFromSelected,
  netCarbs,
  optionLabel,
  quantityMultiplier,
  SERVING_UNIT_KEY,
  unitOptionsFor,
  wouldExceedCalorieGoal,
  type MealType,
} from "@food-tracker/domain";
import type { DiaryEntryDto, FoodListItem } from "@food-tracker/contracts";
import { MEAL_TYPES } from "@food-tracker/contracts";
import { useApi } from "../../config";
import { useKeyboardInset } from "../../hooks/useKeyboardInset";
import { CalorieNagSheet } from "./CalorieNagSheet";
import { FavoriteButton } from "./FavoriteButton";
import { FoodSearchSheet } from "./FoodSearchSheet";
import {
  SheetHeader,
  buttonClass,
  cardClass,
  fieldLabelClass,
  inputClass,
} from "../ui/kit";

export type CalorieNagContext = {
  enabled: boolean;
  dayCalories: number;
  dayProteinG: number;
  dayFatG: number;
  calorieGoal: number | null;
  proteinGoalG: number | null;
  fatGoalG: number | null;
};

type AddFoodSheetProps = {
  dateKey: string;
  loggedOnKey: string;
  meal: MealType;
  initialFoodId?: string | null;
  /** Prefill servings immediately (e.g. barcode lookup result). */
  initialFood?: FoodListItem | null;
  editEntry?: DiaryEntryDto | null;
  calorieNag?: CalorieNagContext | null;
  onClose: (opts?: { nagConceded?: boolean }) => void;
  onCreatedCustom: () => void;
};

export function AddFoodSheet({
  dateKey,
  loggedOnKey,
  meal,
  initialFoodId,
  initialFood = null,
  editEntry = null,
  calorieNag = null,
  onClose,
  onCreatedCustom,
}: AddFoodSheetProps) {
  const api = useApi();
  const queryClient = useQueryClient();
  const keyboardInset = useKeyboardInset();
  const isEditing = Boolean(editEntry);
  const [selected, setSelected] = useState<FoodListItem | null>(
    initialFood ?? null,
  );
  const [quantity, setQuantity] = useState(
    editEntry ? String(editEntry.quantityValue) : "1",
  );
  const [selectedUnit, setSelectedUnit] = useState(SERVING_UNIT_KEY);
  const [pickedMeal, setPickedMeal] = useState<MealType>(
    editEntry?.meal ?? meal,
  );
  const [error, setError] = useState<string | null>(null);
  const [nagOpen, setNagOpen] = useState(false);

  const unitOptions = useMemo(
    () => (selected ? unitOptionsFor(selected) : [SERVING_UNIT_KEY]),
    [selected],
  );

  useEffect(() => {
    if (!selected) return;
    setSelectedUnit(unitOptions[0] ?? SERVING_UNIT_KEY);
    setQuantity("1");
  }, [selected, unitOptions]);

  useEffect(() => {
    if (!initialFoodId || isEditing) return;
    if (initialFood?.id === initialFoodId) return;
    let cancelled = false;
    void api.getFood(initialFoodId).then((food) => {
      if (!cancelled) setSelected(food);
    });
    return () => {
      cancelled = true;
    };
  }, [api, initialFood, initialFoodId, isEditing]);

  // An entry only has its food's id, so look the food up for the star. It stays
  // out of `selected`, which would reset the logged amount, and isn't cached,
  // so reopening the entry never shows an old star.
  const editFood = useQuery({
    queryKey: ["food", editEntry?.foodId],
    queryFn: () => api.getFood(editEntry!.foodId),
    enabled: isEditing,
    gcTime: 0,
  });
  const starFood = isEditing ? editFood.data : selected;

  const unitMode = modeFromSelected(selectedUnit);

  const add = useMutation({
    mutationFn: () =>
      api.addEntry({
        foodId: selected!.id,
        dateKey,
        loggedOnKey,
        meal: pickedMeal,
        quantity: Number(quantity),
        unitMode,
        selectedUnit: unitMode === "food" ? selectedUnit : undefined,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["diary"] }),
        queryClient.invalidateQueries({ queryKey: ["discover"] }),
      ]);
    },
    onError: (err: Error) => {
      setNagOpen(false);
      setError(err.message);
    },
  });

  const update = useMutation({
    mutationFn: () =>
      api.updateEntry(editEntry!.id, {
        quantity: Number(quantity),
        meal: pickedMeal,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["diary"] }),
        queryClient.invalidateQueries({ queryKey: ["discover"] }),
      ]);
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const resolvingInitial = Boolean(initialFoodId) && !selected && !isEditing;
  const fromPicker = !isEditing && !initialFoodId && !initialFood;
  const showServings = isEditing || selected || resolvingInitial;
  const saving = isEditing ? update.isPending : add.isPending;
  const foodName = isEditing
    ? editEntry!.foodNameSnapshot
    : (selected?.name ?? "");
  const foodBrand = isEditing ? null : selected?.brand;
  const amount = Number(quantity);
  const amountValid = Number.isFinite(amount) && amount > 0;

  const preview = useMemo(() => {
    if (isEditing && editEntry) {
      const ratio = amountValid ? amount / editEntry.quantityValue : 0;
      return {
        calories: editEntry.caloriesSnapshot * ratio,
        proteinG: editEntry.proteinGSnapshot * ratio,
        netCarbsG: netCarbs(
          editEntry.carbsGSnapshot * ratio,
          editEntry.fiberGSnapshot * ratio,
        ),
        fatG: editEntry.fatGSnapshot * ratio,
      };
    }
    if (!selected || !amountValid) {
      return { calories: 0, proteinG: 0, netCarbsG: 0, fatG: 0 };
    }
    try {
      const mult = quantityMultiplier(
        amount,
        unitMode,
        selected.servingQty,
        selected.servingsPerRecipe,
        unitMode === "food"
          ? {
              foodServingUnit: selected.servingUnit,
              selectedUnit,
              portions: selected.portions,
            }
          : undefined,
      );
      return {
        calories: selected.calories * mult,
        proteinG: selected.proteinG * mult,
        netCarbsG: netCarbs(selected.carbsG * mult, selected.fiberG * mult),
        fatG: selected.fatG * mult,
      };
    } catch {
      return { calories: 0, proteinG: 0, netCarbsG: 0, fatG: 0 };
    }
  }, [
    amount,
    amountValid,
    editEntry,
    isEditing,
    selected,
    selectedUnit,
    unitMode,
  ]);

  async function commitAdd(viaCalorieNag: boolean) {
    await add.mutateAsync();
    setNagOpen(false);
    onClose(viaCalorieNag ? { nagConceded: true } : undefined);
  }

  function onConfirmAdd() {
    setError(null);
    if (
      calorieNag?.enabled &&
      wouldExceedCalorieGoal(
        calorieNag.dayCalories,
        preview.calories,
        calorieNag.calorieGoal,
      )
    ) {
      setNagOpen(true);
      return;
    }
    void commitAdd(false).catch(() => {
      // error set in mutation onError
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/50">
      {nagOpen && calorieNag ? (
        <CalorieNagSheet
          dayProteinG={calorieNag.dayProteinG}
          dayFatG={calorieNag.dayFatG}
          proteinGoalG={calorieNag.proteinGoalG}
          fatGoalG={calorieNag.fatGoalG}
          onDecline={() => setNagOpen(false)}
          onAllow={() => commitAdd(true)}
        />
      ) : null}
      <div
        className="relative flex h-dvh w-full max-w-[var(--app-max-width)] flex-col overflow-hidden bg-bg shadow-2xl"
        style={showServings ? { paddingBottom: keyboardInset } : undefined}
      >
        {showServings ? (
          <>
            <SheetHeader
              leftLabel={fromPicker ? "Back" : "Cancel"}
              onLeft={() => {
                if (fromPicker) {
                  setSelected(null);
                  setError(null);
                } else {
                  onClose();
                }
              }}
              title={isEditing ? "Edit entry" : "Servings"}
              right={
                starFood ? (
                  <FavoriteButton
                    key={starFood.id}
                    food={starFood}
                    onError={setError}
                  />
                ) : null
              }
            />
            {resolvingInitial ? (
              <p className="px-4 pt-6 text-body text-text-muted">Loading food…</p>
            ) : (
            <>
            <div className="flex min-h-0 flex-col gap-4 overflow-auto px-4 pb-4">
              <div>
                <p className="text-title font-semibold tracking-tight">{foodName}</p>
                {foodBrand ? (
                  <p className="text-body text-text-muted">{foodBrand}</p>
                ) : null}
                {selected ? (
                  <p className="mt-1 text-body text-text-muted">
                    {formatQuantityLabel(
                      selected.servingQty,
                      selected.servingUnit,
                    )}{" "}
                    · {formatNutrient(selected.calories)} kcal / serving
                  </p>
                ) : editEntry ? (
                  <p className="mt-1 text-body text-text-muted">
                    Logged as{" "}
                    {formatQuantityLabel(
                      editEntry.quantityValue,
                      editEntry.quantityUnit,
                    )}
                  </p>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className={fieldLabelClass}>
                  <span>Amount</span>
                  <input
                    type="number"
                    enterKeyHint="done"
                    min="0.01"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    className={inputClass}
                  />
                </label>
                <label className={fieldLabelClass}>
                  <span>Unit</span>
                  {isEditing && editEntry ? (
                    <div className={`${inputClass} text-text-muted`}>
                      {optionLabel(editEntry.quantityUnit)}
                    </div>
                  ) : (
                    <select
                      value={selectedUnit}
                      onChange={(e) => setSelectedUnit(e.target.value)}
                      className={inputClass}
                    >
                      {unitOptions.map((unit) => (
                        <option key={unit} value={unit}>
                          {optionLabel(unit)}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              </div>
              <div className={cardClass}>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-body">
                  <span className="text-text-muted">Energy</span>
                  <span className="text-right tabular-nums">
                    {formatNutrient(preview.calories)} kcal
                  </span>
                  <span className="text-text-muted">Protein</span>
                  <span className="text-right tabular-nums">
                    {formatNutrient(preview.proteinG)} g
                  </span>
                  <span className="text-text-muted">Net carbs</span>
                  <span className="text-right tabular-nums">
                    {formatNutrient(preview.netCarbsG)} g
                  </span>
                  <span className="text-text-muted">Fat</span>
                  <span className="text-right tabular-nums">
                    {formatNutrient(preview.fatG)} g
                  </span>
                </div>
              </div>
              <label className={fieldLabelClass}>
                <span>Meal</span>
                <select
                  value={pickedMeal}
                  onChange={(e) => setPickedMeal(e.target.value as MealType)}
                  className={inputClass}
                >
                  {MEAL_TYPES.map((m) => (
                    <option key={m} value={m}>
                      {mealLabel(m)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {/* Outside the scroll area so the keyboard never covers it. */}
            <div
              className={`flex shrink-0 flex-col gap-4 px-4 ${
                keyboardInset > 0
                  ? "pb-3"
                  : "pb-[max(2rem,env(safe-area-inset-bottom))]"
              }`}
            >
              {error ? <p className="text-body text-danger">{error}</p> : null}
              <button
                type="button"
                disabled={saving || !amountValid}
                onClick={() =>
                  isEditing ? update.mutate() : onConfirmAdd()
                }
                className={buttonClass()}
              >
                {saving
                  ? isEditing
                    ? "Saving…"
                    : "Adding…"
                  : isEditing
                    ? "Save changes"
                    : `Add to ${mealLabel(pickedMeal)}`}
              </button>
            </div>
            </>
            )}
          </>
        ) : null}
        {fromPicker ? (
          <div
            className={showServings ? "hidden" : "flex min-h-0 flex-1 flex-col"}
          >
            <FoodSearchSheet
              title={`Add to ${mealLabel(pickedMeal)}`}
              onClose={() => onClose()}
              onSelect={(food) => {
                setSelected(food);
                setError(null);
              }}
              onCreateCustom={onCreatedCustom}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
