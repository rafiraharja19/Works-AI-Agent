import { useEffect, useRef } from "react";

/**
 * Registry shortcut global (14.4-d): satu pendengar `keydown` untuk seluruh aplikasi.
 * Bila beberapa pendaftaran cocok dengan tombol yang sama, hanya satu yang jalan: cakupan `page` mengalahkan `global`,
 * lalu `priority` yang lebih tinggi, lalu yang terdaftar paling akhir.
 */
export type ShortcutScope = "global" | "page";
export type ShortcutOptions = { enabled?: boolean; allowInInput?: boolean; description?: string; scope?: ShortcutScope; priority?: number };
export type Shortcut = { combo: string; description?: string; scope: ShortcutScope };
export type ShortcutSpec = { combo: string; handler: (event: KeyboardEvent) => void } & ShortcutOptions;

type Entry = {
  id: number;
  combo: string;
  description?: string;
  scope: ShortcutScope;
  priority: number;
  enabled: boolean;
  allowInInput: boolean;
  handler: (event: KeyboardEvent) => void;
};

const entries = new Map<number, Entry>();
let nextId = 0;

export function listShortcuts(): Shortcut[] {
  return [...entries.values()]
    .map(({ combo, description, scope }) => ({ combo, description, scope }))
    .sort((a, b) => a.combo.localeCompare(b.combo));
}

/** Mac bila `userAgentData.platform` (atau `navigator.platform`, lalu UA) menyebut Mac/iOS. */
export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  const platform = uaData?.platform || navigator.platform || navigator.userAgent || "";
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

const KEY_LABELS: Record<string, string> = { escape: "Esc", enter: "Enter", " ": "Space", arrowup: "↑", arrowdown: "↓", arrowleft: "←", arrowright: "→" };

/** Satu-satunya pemformat tampilan: "Ctrl+Shift+N" di Windows/Linux, "⇧⌘N" di Mac. */
export function formatShortcut(combo: string, mac: boolean = isMacPlatform()): string {
  const keys = combo.toLowerCase().split("+");
  const key = keys.at(-1) ?? "";
  const modifiers = keys.slice(0, -1);
  const label = KEY_LABELS[key] ?? key.toUpperCase();
  if (mac) return [modifiers.includes("alt") ? "⌥" : "", modifiers.includes("shift") ? "⇧" : "", modifiers.includes("mod") ? "⌘" : "", label].join("");
  return [modifiers.includes("mod") ? "Ctrl" : "", modifiers.includes("alt") ? "Alt" : "", modifiers.includes("shift") ? "Shift" : "", label].filter(Boolean).join("+");
}

function isTextInput(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

export function matches(event: KeyboardEvent, combo: string, mac: boolean = isMacPlatform()) {
  const keys = combo.toLowerCase().split("+");
  const key = keys.at(-1)!;
  const hasMod = keys.includes("mod");
  const hasShift = keys.includes("shift");
  const hasAlt = keys.includes("alt");
  const modPressed = mac ? event.metaKey : event.ctrlKey;
  return (
    event.key.toLowerCase() === key &&
    modPressed === hasMod &&
    event.shiftKey === hasShift &&
    event.altKey === hasAlt &&
    (mac || !event.metaKey) &&
    (mac || hasMod || !event.ctrlKey)
  );
}

function outranks(a: Entry, b: Entry) {
  const scopeA = a.scope === "page" ? 1 : 0;
  const scopeB = b.scope === "page" ? 1 : 0;
  if (scopeA !== scopeB) return scopeA > scopeB;
  if (a.priority !== b.priority) return a.priority > b.priority;
  return a.id > b.id;
}

/** Pendaftaran yang berhak menangani event ini, atau undefined. Diekspor untuk uji. */
export function resolveShortcut(event: KeyboardEvent): Entry | undefined {
  const inInput = isTextInput(event.target);
  const mac = isMacPlatform();
  let best: Entry | undefined;
  for (const entry of entries.values()) {
    if (!entry.enabled || (inInput && !entry.allowInInput) || !matches(event, entry.combo, mac)) continue;
    if (!best || outranks(entry, best)) best = entry;
  }
  return best;
}

function onKeyDown(event: KeyboardEvent) {
  // Esc yang sudah dipakai lapisan Radix (popover Select, menu, dialog) menutup lapisan itu saja; jangan ikut menghentikan jawaban (14b.17d).
  if (event.key === "Escape" && event.defaultPrevented) return;
  const entry = resolveShortcut(event);
  if (!entry) return;
  event.preventDefault();
  entry.handler(event);
}

function register(entry: Entry) {
  if (entries.size === 0 && typeof window !== "undefined") window.addEventListener("keydown", onKeyDown);
  entries.set(entry.id, entry);
}

function unregister(id: number) {
  entries.delete(id);
  if (entries.size === 0 && typeof window !== "undefined") window.removeEventListener("keydown", onKeyDown);
}

function toEntry(id: number, spec: ShortcutSpec): Entry {
  return {
    id,
    combo: spec.combo,
    description: spec.description,
    scope: spec.scope ?? "page",
    priority: spec.priority ?? 0,
    enabled: spec.enabled !== false,
    allowInInput: spec.allowInInput ?? spec.combo.toLowerCase() === "escape",
    handler: spec.handler,
  };
}

/** Daftarkan beberapa shortcut sekaligus; `specs` boleh dibuat ulang tiap render (handler selalu yang terbaru). */
export function useShortcuts(specs: ShortcutSpec[]) {
  const specsRef = useRef(specs);
  specsRef.current = specs;
  const idsRef = useRef<number[]>([]);
  const signature = specs.map((spec) => [spec.combo, spec.description, spec.scope, spec.priority, spec.enabled, spec.allowInInput].join("|")).join("\n");

  useEffect(() => {
    const ids = specsRef.current.map((spec, index) => {
      const id = (idsRef.current[index] ??= nextId++); // id tetap per posisi: pendaftaran ulang tidak mengubah urutan tie-break
      register(toEntry(id, { ...spec, handler: (event) => specsRef.current[index]?.handler(event) }));
      return id;
    });
    return () => ids.forEach(unregister);
  }, [signature]);
}

export function useShortcut(combo: string, handler: (event: KeyboardEvent) => void, options: ShortcutOptions = {}) {
  useShortcuts([{ combo, handler, ...options }]);
}
