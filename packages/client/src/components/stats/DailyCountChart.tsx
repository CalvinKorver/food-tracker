import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DayCountDto } from "@food-tracker/contracts";
import { formatDayLabel } from "@food-tracker/domain";
import { cardClass } from "../ui/kit";

/** Bars for one count per day. Tap, drag or use the arrow keys to read a day. */
export function DailyCountChart({
  title,
  days,
  note,
}: {
  title: string;
  days: DayCountDto[];
  note?: string;
}) {
  const last = days.length - 1;
  const [picked, setPicked] = useState(last);
  const selected = Math.min(picked, last);
  const day = days[selected]!;
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const max = Math.max(1, ...days.map((d) => d.count));

  function pickAt(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const index = Math.floor(((e.clientX - box.left) / box.width) * days.length);
    setPicked(Math.max(0, Math.min(last, index)));
  }

  function onKeyDown(e: KeyboardEvent) {
    const next = {
      ArrowLeft: selected - 1,
      ArrowDown: selected - 1,
      ArrowRight: selected + 1,
      ArrowUp: selected + 1,
      Home: 0,
      End: last,
    }[e.key];
    if (next == null) return;
    e.preventDefault();
    setPicked(Math.max(0, Math.min(last, next)));
  }

  return (
    <section className={cardClass}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-heading font-semibold">{title}</h2>
          <p className="mt-0.5 text-caption text-text-muted">
            <span className="mr-1 text-display font-semibold tracking-tight text-text">
              {total.toLocaleString("en-US")}
            </span>
            in {days.length} days
          </p>
        </div>
        <p className="pt-0.5 text-right text-caption text-text-muted">
          {formatDayLabel(day.dateKey)}
          <span className="block text-heading font-semibold tabular-nums text-text">
            {day.count.toLocaleString("en-US")}
          </span>
        </p>
      </div>

      <div className="mt-4 flex gap-2">
        <div
          className="flex h-28 shrink-0 flex-col justify-between text-right text-caption leading-none tabular-nums text-text-muted"
          aria-hidden
        >
          <span>{max.toLocaleString("en-US")}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="slider"
            tabIndex={0}
            aria-label={`${title}, day`}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={selected}
            aria-valuetext={`${formatDayLabel(day.dateKey)}: ${day.count}`}
            onPointerDown={pickAt}
            onPointerMove={pickAt}
            onKeyDown={onKeyDown}
            className="flex h-28 touch-pan-y cursor-pointer border-y border-border outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
          >
            {days.map((d, i) => (
              <div
                key={d.dateKey}
                className={`flex h-full flex-1 items-end px-px ${
                  i === selected ? "bg-surface-hover" : ""
                }`}
              >
                {d.count > 0 ? (
                  <div
                    className="w-full rounded-t bg-accent"
                    style={{ height: `${Math.max(3, (d.count / max) * 100)}%` }}
                  />
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-caption text-text-muted">
            <span>{formatDayLabel(days[0]!.dateKey)}</span>
            <span>{formatDayLabel(days[last]!.dateKey)}</span>
          </div>
        </div>
      </div>
      {note ? <p className="mt-3 text-caption text-text-muted">{note}</p> : null}
    </section>
  );
}
