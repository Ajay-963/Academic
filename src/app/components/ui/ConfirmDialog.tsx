"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertTriangleIcon, XIcon } from "./Icons";

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((element) => {
    if (element.closest("[aria-hidden='true']")) {
      return false;
    }

    return element.getClientRects().length > 0;
  });
}

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  description: string | ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "danger";
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
};

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  const loadingRef = useRef(loading);

  useEffect(() => {
    onCancelRef.current = onCancel;
    loadingRef.current = loading;
  }, [onCancel, loading]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousFocusedElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (!loadingRef.current && cancelButtonRef.current) {
      cancelButtonRef.current.focus();
    } else {
      dialogRef.current?.focus();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!loadingRef.current) {
          event.preventDefault();
          onCancelRef.current();
        }
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const dialog = dialogRef.current;
      if (!dialog) {
        return;
      }

      const focusable = getFocusableElements(dialog);

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      const isInsideDialog =
        activeElement instanceof HTMLElement && dialog.contains(activeElement);

      if (event.shiftKey) {
        if (
          !isInsideDialog ||
          activeElement === dialog ||
          activeElement === first
        ) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (
        !isInsideDialog ||
        activeElement === dialog ||
        activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);

      if (previousFocusedElement && previousFocusedElement.isConnected) {
        previousFocusedElement.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || !loading) {
      return;
    }

    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const activeElement = document.activeElement;
    if (
      !(activeElement instanceof HTMLElement) ||
      !dialog.contains(activeElement) ||
      activeElement.hasAttribute("disabled")
    ) {
      dialog.focus();
    }
  }, [open, loading]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }

        if (loading) {
          event.preventDefault();
          return;
        }

        onCancel();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-xl outline-none"
      >
        <div className="flex items-start justify-between gap-4 p-6 pb-4">
          <div className="flex items-start gap-3.5">
            {variant === "danger" && (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-600 dark:text-red-400">
                <AlertTriangleIcon className="h-5 w-5" />
              </div>
            )}

            <div>
              <h2
                id={titleId}
                className="text-base font-semibold text-foreground"
              >
                {title}
              </h2>

              <div
                id={descriptionId}
                className="mt-1.5 whitespace-pre-line text-sm leading-6 text-muted"
              >
                {description}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-border bg-surface-muted/50 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              variant === "danger"
                ? "bg-red-600 text-white hover:bg-red-700"
                : "bg-brand text-brand-foreground hover:opacity-90"
            }`}
          >
            {loading ? "Please wait..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
