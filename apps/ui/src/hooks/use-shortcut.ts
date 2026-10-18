import { useEffect, useRef } from "react";

export type ShortcutOptions = { enabled?: boolean; allowInInput?: boolean; description?: string };
export type Shortcut = { combo: string; description?: string };

const registry = new Map<number, Shortcut>();
let nextId = 0;

export function listShortcuts(): Shortcut[] {
  return [...registry.values()].sort((a, b) => a.combo.localeCompare(b.combo));
}

function isMac() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

function isTextInput(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

function matches(event: KeyboardEvent, combo: string) {
  const keys = combo.toLowerCase().split("+");
  const key = keys.at(-1) === "escape" ? "escape" : keys.at(-1)!;
  const hasMod = keys.includes("mod");
  const hasShift = keys.includes("shift");
  const hasAlt = keys.includes("alt");
  const pressedKey = event.key.toLowerCase();
  const modPressed = isMac() ? event.metaKey : event.ctrlKey;
  return (
    pressedKey === key &&
    modPressed === hasMod &&
    event.shiftKey === hasShift &&
    event.altKey === hasAlt &&
    (isMac() || !event.metaKey) &&
    (isMac() || hasMod || !event.ctrlKey)
  );
}

export function useShortcut(
  combo: string,
  handler: (event: KeyboardEvent) => void,
  options: ShortcutOptions = {},
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const idRef = useRef<number | null>(null);

  useEffect(() => {
    if (idRef.current === null) idRef.current = nextId++;
    const id = idRef.current;
    registry.set(id, { combo, description: options.description });
    return () => {
      registry.delete(id);
    };
  }, [combo, options.description]);

  useEffect(() => {
    if (options.enabled === false) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const allowInInput = options.allowInInput ?? combo.toLowerCase() === "escape";
      if (isTextInput(event.target) && !allowInInput) return;
      if (!matches(event, combo)) return;
      event.preventDefault();
      handlerRef.current(event);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [combo, options.allowInInput, options.enabled]);
}
