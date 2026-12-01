"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Close } from "./icons";

/*
 * Page scroll is frozen while any dialog is open. A shared count, rather than
 * each dialog saving and restoring the old value, means overlapping dialogs
 * can never leave the page stuck unscrollable: scrolling always comes back
 * when the last one closes.
 */
let openDialogs = 0;

function lockScroll() {
  openDialogs += 1;
  if (openDialogs === 1) document.body.style.overflow = "hidden";
}

function unlockScroll() {
  openDialogs = Math.max(0, openDialogs - 1);
  if (openDialogs === 0) document.body.style.overflow = "";
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 620,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // Kept in a ref so a parent passing a new onClose each render doesn't
  // re-run the effects below (which would also steal focus while typing).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Freeze page scroll and focus the first field — once per opening.
  useEffect(() => {
    if (!open) return;
    lockScroll();
    panel.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
    return unlockScroll;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
      if (event.key !== "Tab") return;

      // Keep focus inside the dialog, so tabbing can't wander onto the page
      // behind the backdrop.
      const focusable = panel.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!open) return null;

  // Rendered at the top of the page, so no transformed ancestor (an entrance
  // animation, a hovered card) can trap it inside its own box.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 sm:p-10">
      <div
        className="fade-in fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        style={{ maxWidth: width }}
        className="scale-in relative my-auto w-full rounded-xl border border-line-strong bg-overlay shadow-[0_28px_70px_-14px_rgba(0,0,0,0.85)]"
      >
        <header className="flex items-start justify-between gap-6 border-b border-line px-5 py-4">
          <div>
            <h2 id={titleId} className="text-[14px] font-medium tracking-[-0.015em] text-ink">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1 max-w-[56ch] text-[12px] leading-relaxed text-ink-3">
                {description}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost -mr-1.5 -mt-1 h-7 w-7 px-0 max-sm:h-11 max-sm:w-11" aria-label="Close">
            <Close />
          </button>
        </header>

        <div className="px-5 py-5">{children}</div>

        {footer && (
          <footer className="flex items-center justify-end gap-2 border-t border-line bg-white/[0.012] px-5 py-3.5">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = "Delete",
  pending = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  pending?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width={460}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={pending}>
            {pending ? "Deleting…" : confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-[12.5px] leading-relaxed text-ink-2">{body}</div>
    </Modal>
  );
}
