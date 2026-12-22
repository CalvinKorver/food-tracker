import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router-dom";

/*
 * Shared look for the whole app (see design/mockups/today.html).
 * Single-element styles are class strings, so they work on <button>, <Link>
 * or <div> alike; components exist only where there is shared markup.
 */

/** Big white card. */
export const cardClass =
  "rounded-card border border-border bg-surface p-5 shadow-card";

/** Compact one-line bordered row (~42px). */
export const rowCardClass =
  "flex w-full items-center gap-3 rounded-row border border-border bg-surface px-3.5 py-2.5 text-left text-body leading-5";

/** Same row, for <button>/<Link> rows that respond to taps. */
export const rowCardButtonClass = `${rowCardClass} transition hover:bg-surface-hover active:scale-[0.99] disabled:opacity-60`;

export const inputClass =
  "w-full rounded-row border border-border bg-surface px-3.5 py-2.5 text-heading text-text outline-none placeholder:text-text-muted focus:border-accent";

/** <label> wrapping a caption and an input. */
export const fieldLabelClass =
  "flex flex-col gap-1.5 text-caption text-text-soft";

const BUTTON_VARIANTS = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  secondary: "border border-border bg-surface text-text hover:bg-surface-hover",
  danger: "border border-danger/40 bg-surface text-danger",
} as const;

export function buttonClass(
  variant: keyof typeof BUTTON_VARIANTS = "primary",
  size: "md" | "lg" = "lg",
) {
  return `inline-flex items-center justify-center gap-2 rounded-row font-semibold transition active:scale-[0.99] disabled:opacity-50 ${
    size === "lg" ? "px-4 py-3.5 text-heading" : "px-3.5 py-2 text-body"
  } ${BUTTON_VARIANTS[variant]}`;
}

const TINTS = {
  plain: "border-border bg-chip text-text-soft",
  sage: "border-sage-border bg-sage text-text",
  butter: "border-butter-border bg-butter text-text",
  lavender: "border-lavender-border bg-lavender text-text",
} as const;

export type Tint = keyof typeof TINTS;

export function tintClass(tint: Tint) {
  return TINTS[tint];
}

export function Chip({
  tint = "plain",
  className = "",
  children,
}: {
  tint?: Tint;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-block shrink-0 rounded-chip border px-2 py-0.5 text-caption tabular-nums ${TINTS[tint]} ${className}`}
    >
      {children}
    </span>
  );
}

const iconButtonClass =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-text outline-none transition hover:bg-surface-hover active:scale-95 focus-visible:ring-2 focus-visible:ring-accent/70";

/** 44px round outlined button; a Link when `to` is given. */
export function IconButton({
  label,
  to,
  state,
  onClick,
  children,
}: {
  label: string;
  to?: string;
  state?: unknown;
  onClick?: () => void;
  children: ReactNode;
}) {
  return to ? (
    <Link to={to} state={state} aria-label={label} className={iconButtonClass}>
      {children}
    </Link>
  ) : (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={iconButtonClass}
    >
      {children}
    </button>
  );
}

const ICON_PATHS = {
  back: "M15 5l-7 7 7 7",
  forward: "M9 5l7 7-7 7",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
} as const;

export function Icon({
  name,
  size = 18,
}: {
  name: keyof typeof ICON_PATHS;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** Large left title; optional round back button and right-side actions. */
export function PageHeader({
  title,
  back,
  backState,
  onBack,
  actions,
}: {
  title: ReactNode;
  back?: string;
  backState?: unknown;
  onBack?: () => void;
  actions?: ReactNode;
}) {
  return (
    <header className="flex min-h-11 items-center gap-3">
      {back || onBack ? (
        <IconButton label="Back" to={back} state={backState} onClick={onBack}>
          <Icon name="back" />
        </IconButton>
      ) : null}
      <h1 className="min-w-0 flex-1 truncate text-title font-semibold tracking-tight">
        {title}
      </h1>
      {actions ? <div className="flex shrink-0 gap-2">{actions}</div> : null}
    </header>
  );
}

/** Section title with muted meta and an optional green underlined action. */
export function SectionHeader({
  title,
  meta,
  action,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
      <h2 className="min-w-0 truncate text-heading font-semibold">
        {title}
        {meta != null ? (
          <span className="ml-1.5 text-body font-normal text-text-muted tabular-nums">
            {meta}
          </span>
        ) : null}
      </h2>
      {action}
    </div>
  );
}

export const linkActionClass =
  "shrink-0 text-body text-accent-ink underline underline-offset-[3px]";

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-row border border-dashed border-border px-3.5 py-2.5 text-center text-body leading-5 text-text-muted">
      {children}
    </p>
  );
}

export const errorBannerClass =
  "rounded-row border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-body text-danger";

export function ErrorBanner({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="alert" className={`${errorBannerClass} ${className}`}>
      {children}
    </div>
  );
}

/** Label above an input, with optional hint/error underneath. */
export function TextField({
  label,
  error,
  hint,
  suffix,
  ...input
}: ComponentProps<"input"> & {
  label: ReactNode;
  error?: string | null;
  hint?: ReactNode;
  suffix?: ReactNode;
}) {
  return (
    <label className={fieldLabelClass}>
      {label}
      <span className="flex items-center gap-2">
        <input
          {...input}
          className={`${inputClass} ${input.className ?? ""}`}
        />
        {suffix ? (
          <span className="w-9 shrink-0 text-body text-text-muted">{suffix}</span>
        ) : null}
      </span>
      {hint ? <span className="text-text-muted">{hint}</span> : null}
      {error ? <span className="text-danger">{error}</span> : null}
    </label>
  );
}

/** Header row of a full-screen sheet: text button left, title, optional right slot. */
export function SheetHeader({
  leftLabel,
  onLeft,
  title,
  right,
}: {
  leftLabel: string;
  onLeft: () => void;
  title: ReactNode;
  right?: ReactNode;
}) {
  return (
    <header className="grid grid-cols-[5rem_1fr_5rem] items-center gap-2 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={onLeft}
        className="justify-self-start text-heading text-accent-ink"
      >
        {leftLabel}
      </button>
      <h2 className="truncate text-center text-heading font-semibold">
        {title}
      </h2>
      <div className="justify-self-end">{right}</div>
    </header>
  );
}

/** Solid black selected pill, outlined others. */
export function PillTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  label?: string;
  tabs: readonly (readonly [T, string])[];
  value: T;
  onChange: (tab: T) => void;
}) {
  return (
    <div className="flex gap-2" role="group" aria-label={label}>
      {tabs.map(([id, text]) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className={`rounded-full border px-4 py-1.5 text-body font-medium transition ${
            value === id
              ? "border-text bg-text text-bg"
              : "border-border bg-surface text-text-soft hover:bg-surface-hover"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
