import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

type UseModalPanelFocusOptions = {
  active: boolean;
  modal: boolean;
  containerRef: RefObject<HTMLElement | null>;
  initialFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => {
      if (element.hidden || element.getAttribute("aria-hidden") === "true") return false;
      if (
        element.tabIndex < 0 ||
        element.matches(":disabled") ||
        element.getAttribute("aria-disabled") === "true" ||
        element.closest("[inert]")
      ) {
        return false;
      }
      const style = window.getComputedStyle(element);
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        element.getClientRects().length > 0
      );
    },
  );
}

export function useModalPanelFocus({
  active,
  modal,
  containerRef,
  initialFocusRef,
  onClose,
}: UseModalPanelFocusOptions) {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    if (!modal) {
      const handlePanelKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && container.contains(event.target as Node)) {
          onCloseRef.current();
        }
      };
      container.addEventListener("keydown", handlePanelKeyDown);
      return () => container.removeEventListener("keydown", handlePanelKeyDown);
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const initialTarget = initialFocusRef.current ?? container;
    initialTarget.focus();

    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      // Dialog/menu/popover Radix yang dirender di luar panel menangani Esc dan Tab miliknya sendiri;
      // jangan menutup panel atau merebut fokus darinya.
      if (event.target instanceof Element) {
        const layer = event.target.closest('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]');
        if (layer && !container.contains(layer)) return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = getFocusableElements(container);
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const focused = document.activeElement;
      if (!container.contains(focused) || !focusable.includes(focused as HTMLElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && focused === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && focused === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleDocumentKeyDown);
    return () => {
      document.removeEventListener("keydown", handleDocumentKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [active, containerRef, initialFocusRef, modal]);
}
