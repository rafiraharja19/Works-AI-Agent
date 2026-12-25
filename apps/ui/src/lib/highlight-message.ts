import { scrollElementWithinContainer } from "@/lib/scroll-within";

const timers = new WeakMap<HTMLElement, number>();

export function highlightMessage(messageId: string) {
  if (typeof document === "undefined") return;
  const element =
    document.getElementById(`msg-${messageId}`) ??
    document.getElementById(messageId) ??
    Array.from(document.querySelectorAll<HTMLElement>("[data-message-id]")).find(
      (node) => node.dataset.messageId === messageId,
    );
  if (!element) return;
  scrollElementWithinContainer(element, { block: "center" });
  flashMessage(element);
}

/** The brief highlight alone, for callers that do their own scrolling. */
export function flashMessage(element: HTMLElement) {
  element.classList.remove("msg-highlight");
  void element.offsetWidth;
  element.classList.add("msg-highlight");
  const timer = timers.get(element);
  if (timer) window.clearTimeout(timer);
  timers.set(
    element,
    window.setTimeout(() => {
      element.classList.remove("msg-highlight");
      timers.delete(element);
    }, 2000),
  );
}
