/* Class strings with no React imports, so server pages can use them too. */

/** Card look without padding. */
export const cardFrameClass =
  "rounded-card border border-border bg-surface shadow-card";

/** Big white card. */
export const cardClass = `${cardFrameClass} p-5`;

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
