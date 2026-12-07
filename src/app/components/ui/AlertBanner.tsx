import type { ReactNode } from "react";
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  InfoIcon,
  XIcon,
} from "./Icons";

export type AlertBannerVariant =
  | "info"
  | "success"
  | "warning"
  | "error";

type AlertBannerProps = {
  variant?: AlertBannerVariant;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
};

const variantStyles: Record<
  AlertBannerVariant,
  { container: string; iconColor: string }
> = {
  info: {
    container:
      "border-border bg-surface-muted/80 text-foreground",
    iconColor: "text-muted-strong",
  },
  success: {
    container:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200",
    iconColor: "text-emerald-600 dark:text-emerald-400",
  },
  warning: {
    container:
      "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-200",
    iconColor: "text-amber-600 dark:text-amber-400",
  },
  error: {
    container:
      "border-red-500/25 bg-red-500/10 text-red-800 dark:text-red-200",
    iconColor: "text-red-600 dark:text-red-400",
  },
};

function VariantIcon({ variant }: { variant: AlertBannerVariant }) {
  const iconClass = `h-4 w-4 shrink-0 mt-0.5 ${variantStyles[variant].iconColor}`;

  if (variant === "success") {
    return <CheckCircleIcon className={iconClass} />;
  }

  if (variant === "warning") {
    return <AlertTriangleIcon className={iconClass} />;
  }

  if (variant === "error") {
    return <AlertCircleIcon className={iconClass} />;
  }

  return <InfoIcon className={iconClass} />;
}

export default function AlertBanner({
  variant = "info",
  title,
  children,
  onDismiss,
  className = "",
}: AlertBannerProps) {
  const role =
    variant === "error" || variant === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${variantStyles[variant].container} ${className}`}
    >
      <VariantIcon variant={variant} />

      <div className="min-w-0 flex-1 whitespace-pre-line leading-6">
        {title && (
          <p className="font-semibold text-foreground">{title}</p>
        )}
        <div>{children}</div>
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
        >
          <XIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
