export type StatusBadgeVariant =
  | "safe"
  | "warning"
  | "danger"
  | "active"
  | "inactive"
  | "ongoing"
  | "upcoming"
  | "completed"
  | "neutral";

type StatusBadgeProps = {
  variant: StatusBadgeVariant;
  label: string;
  showDot?: boolean;
  size?: "sm" | "md";
  className?: string;
};

const variantStyles: Record<
  StatusBadgeVariant,
  { container: string; dot: string }
> = {
  safe: {
    container:
      "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  warning: {
    container:
      "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  danger: {
    container:
      "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300",
    dot: "bg-red-500",
  },
  active: {
    container:
      "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  inactive: {
    container:
      "border-border bg-surface-muted text-muted-strong",
    dot: "bg-slate-400 dark:bg-slate-500",
  },
  ongoing: {
    container:
      "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    dot: "bg-indigo-500",
  },
  upcoming: {
    container:
      "border-border bg-surface-muted text-muted-strong",
    dot: "bg-slate-400 dark:bg-slate-500",
  },
  completed: {
    container:
      "border-border bg-surface-muted/70 text-muted",
    dot: "bg-slate-300 dark:bg-slate-600",
  },
  neutral: {
    container:
      "border-border bg-surface-muted text-muted-strong",
    dot: "bg-slate-400 dark:bg-slate-500",
  },
};

export default function StatusBadge({
  variant,
  label,
  showDot = true,
  size = "md",
  className = "",
}: StatusBadgeProps) {
  const style = variantStyles[variant];
  const sizeClass =
    size === "sm"
      ? "px-2.5 py-0.5 text-[11px]"
      : "px-3 py-1 text-xs";

  return (
    <span
      title={label}
      className={`inline-flex max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${sizeClass} ${style.container} ${className}`}
    >
      {showDot && (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`}
          aria-hidden="true"
        />
      )}
      <span className="truncate">{label}</span>
    </span>
  );
}
