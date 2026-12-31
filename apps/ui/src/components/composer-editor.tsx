import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type AriaAttributes,
  type ClipboardEvent,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { ComposerChip } from "@/lib/composer-commands";
import { ProviderLogo } from "@/components/provider-logo";
import { splitLinks, type TextSegment } from "@/lib/link-detect";
import { ensureFavicon, faviconStatus, faviconUrl, faviconsAvailable, subscribeFavicons } from "@/lib/favicon-cache";

// Editor teks polos berbasis contentEditable untuk Chat Composer (Phase 214, Inline Link Favicon).
// Sumber kebenaran tetap string `value` + offset caret, sehingga util composer-list (list otomatis,
// Tab, deteksi indent) bekerja seperti di textarea. DOM hanya berisi teks (`white-space: pre-wrap`)
// dan <span data-composer-link> per URL; favicon digambar lewat ::before (bukan node), jadi offset
// caret, salin-tempel, dan pembaca layar hanya melihat teks URL.
// 38.2a: perintah dikenal digambar sebagai chip `contenteditable=false`; di `value` ia tetap teks sumbernya (`/goal `),
// jadi semua offset menghitung chip sepanjang sumbernya dan memperlakukannya sebagai satu karakter atomik.

export type ComposerEditorHandle = {
  focus: () => void;
  /** Seleksi saat ini sebagai offset di `value` (ujung teks bila fokus di luar editor). */
  getSelection: () => { start: number; end: number };
  /** Letakkan caret pada offset; diabaikan bila editor tidak sedang fokus. */
  setCaret: (offset: number) => void;
};

/** `pasted`: teks ditempel atau dijatuhkan, bukan diketik (38.2b2). */
export type ComposerChange = { value: string; caret: number; typedSpace: boolean; pasted?: boolean };

type Snapshot = { value: string; caret: number };
type EditKind = "type" | "edit" | "history";

const LINK_ATTR = "data-composer-link";
const TRAILING_ATTR = "data-composer-trailing";
const CHIP_ATTR = "data-composer-chip";
/** Logo model bisa datang sesudah chip digambar; bedanya memicu gambar ulang. */
const ICON_ATTR = "data-chip-provider";
const HISTORY_LIMIT = 100;
const COALESCE_MS = 1000;

/** Serialisasi DOM editor (atau potongan Range) menjadi string nilai. */
function readText(node: Node): string {
  let out = "";
  const walk = (current: Node) => {
    if (current.nodeType === Node.TEXT_NODE) {
      out += (current as Text).data;
      return;
    }
    if (current instanceof HTMLElement) {
      const source = current.getAttribute(CHIP_ATTR);
      if (source !== null) {
        out += source;
        return;
      }
      // Baris baru selalu disimpan sebagai "\n" di node teks. <br> hanya penanda baris akhir milik
      // editor atau sisa browser (mis. Chrome menyisipkan <br> saat semua isi dihapus): abaikan.
      if (current.tagName === "BR") return;
      // Blok sisipan browser (jarang; Enter sudah dikendalikan) dianggap baris baru.
      if ((current.tagName === "DIV" || current.tagName === "P") && out && !out.endsWith("\n"))
        out += "\n";
    }
    current.childNodes.forEach(walk);
  };
  walk(node);
  return out;
}

function offsetOf(root: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange();
  range.setStart(root, 0);
  const chip = (node instanceof Element ? node : node.parentElement)?.closest(`[${CHIP_ATTR}]`);
  // Titik di dalam chip digeser ke depan/belakangnya.
  if (chip && root.contains(chip)) range[offset > 0 ? "setEndAfter" : "setEndBefore"](chip);
  else range.setEnd(node, offset);
  return readText(range.cloneContents()).length;
}

function selectionIn(root: HTMLElement, fallback: number): { start: number; end: number } {
  const selection = typeof window === "undefined" ? null : window.getSelection();
  if (!selection || selection.rangeCount === 0) return { start: fallback, end: fallback };
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer))
    return { start: fallback, end: fallback };
  return {
    start: offsetOf(root, range.startContainer, range.startOffset),
    end: offsetOf(root, range.endContainer, range.endOffset),
  };
}

/** Titik DOM untuk offset di `value`. */
function pointAt(root: HTMLElement, offset: number): [Node, number] {
  const nodes = root.childNodes;
  let remaining = offset;
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]!;
    if (node instanceof HTMLElement && node.hasAttribute(CHIP_ATTR)) {
      if (remaining <= 0) return [root, index];
      remaining -= node.getAttribute(CHIP_ATTR)!.length;
      if (remaining <= 0 && nodes[index + 1]?.nodeType !== Node.TEXT_NODE) return [root, index + 1];
      continue;
    }
    const text = (node.nodeType === Node.TEXT_NODE ? node : node.firstChild) as Text | null;
    if (!text) continue;
    if (remaining <= text.data.length) return [text, Math.max(remaining, 0)];
    remaining -= text.data.length;
  }
  const trailing = root.lastChild instanceof HTMLElement && root.lastChild.hasAttribute(TRAILING_ATTR);
  return [root, nodes.length - (trailing ? 1 : 0)];
}

function placeCaret(root: HTMLElement, offset: number) {
  window.getSelection()?.collapse(...pointAt(root, offset));
}

function select(root: HTMLElement, anchor: number, focus: number) {
  window.getSelection()?.setBaseAndExtent(...pointAt(root, anchor), ...pointAt(root, focus));
}

type Part = TextSegment | { text: string; chip: ComposerChip };

function toParts(value: string, chips: ComposerChip[]): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const chip of chips) {
    parts.push(...splitLinks(value.slice(last, chip.start)), { text: value.slice(chip.start, chip.end), chip });
    last = chip.end;
  }
  return [...parts, ...splitLinks(value.slice(last))];
}

function chipElement(source: string, chip: ComposerChip, icon: Node | null) {
  const span = document.createElement("span");
  span.setAttribute("contenteditable", "false");
  span.setAttribute(CHIP_ATTR, source);
  span.title = chip.command.description;
  if (icon) span.append(icon.cloneNode(true));
  const hidden = document.createElement("span");
  hidden.className = "sr-only";
  hidden.textContent = chip.command.group === "skills" ? "Skill: " : "Command: ";
  const name = document.createElement("span");
  name.setAttribute("data-composer-chip-name", "");
  name.textContent = (chip.label ?? chip.command.name).slice(1);
  span.setAttribute(ICON_ATTR, chip.providerId ?? "");
  span.append(hidden, name);
  return span;
}

function applyFavicon(span: HTMLElement) {
  const domain = span.getAttribute(LINK_ATTR) ?? "";
  span.dataset.favicon = faviconsAvailable() && faviconStatus(domain) !== "error" ? "image" : "fallback";
  if (faviconsAvailable()) span.style.setProperty("--composer-favicon", `url("${faviconUrl(domain)}")`);
}

/** DOM sudah mencerminkan `segments` persis? Bila ya, tak perlu dibangun ulang (caret aman). */
function domMatches(root: HTMLElement, segments: Part[], trailing: boolean): boolean {
  const nodes = root.childNodes;
  if (nodes.length !== segments.length + (trailing ? 1 : 0)) return false;
  const segmentsMatch = segments.every((segment, index) => {
    const node = nodes[index];
    if ("chip" in segment)
      return node instanceof HTMLElement && node.getAttribute(CHIP_ATTR) === segment.text && node.getAttribute(ICON_ATTR) === (segment.chip.providerId ?? "");
    if (!segment.link)
      return node.nodeType === Node.TEXT_NODE && (node as Text).data === segment.text;
    return (
      node instanceof HTMLElement &&
      node.getAttribute(LINK_ATTR) === segment.link.domain &&
      node.dataset.href === segment.link.href &&
      node.childNodes.length === 1 &&
      node.firstChild?.nodeType === Node.TEXT_NODE &&
      node.textContent === segment.text
    );
  });
  if (!segmentsMatch) return false;
  if (!trailing) return true;
  const last = nodes[nodes.length - 1];
  return last instanceof HTMLElement && last.hasAttribute(TRAILING_ATTR);
}

function renderInto(
  root: HTMLElement,
  segments: Part[],
  trailing: boolean,
  linkHint: string,
  icons: HTMLElement,
) {
  const fragment = document.createDocumentFragment();
  let chipCount = 0;
  for (const segment of segments) {
    if ("chip" in segment) {
      // Ikon digambar tersembunyi oleh React dengan urutan yang sama dengan chip.
      fragment.append(chipElement(segment.text, segment.chip, icons.children[chipCount++]?.firstChild ?? null));
      continue;
    }
    if (!segment.link) {
      fragment.append(document.createTextNode(segment.text));
      continue;
    }
    const span = document.createElement("span");
    span.setAttribute(LINK_ATTR, segment.link.domain);
    span.dataset.href = segment.link.href;
    span.title = linkHint;
    span.append(document.createTextNode(segment.text));
    ensureFavicon(segment.link.domain);
    applyFavicon(span);
    fragment.append(span);
  }
  // `pre-wrap` tidak menampilkan baris kosong untuk "\n" terakhir; <br> penanda membuatnya terlihat
  // (juga memberi caret tempat di belakang chip penutup).
  if (trailing) {
    const br = document.createElement("br");
    br.setAttribute(TRAILING_ATTR, "");
    fragment.append(br);
  }
  root.replaceChildren(fragment);
}

type ComposerEditorProps = {
  value: string;
  onChange: (change: ComposerChange) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onPaste?: (event: ClipboardEvent<HTMLDivElement>) => void;
  onFocus?: (event: FocusEvent<HTMLDivElement>) => void;
  onBlur?: (event: FocusEvent<HTMLDivElement>) => void;
  disabled?: boolean;
  placeholder: string;
  /** Petunjuk argumen di belakang chip terakhir (digambar CSS). */
  argPlaceholder?: string;
  /** Tooltip pada link di dalam editor (cara membukanya). */
  linkHint: string;
  /** Chip untuk `value` saat ini, urut posisi dan tidak tumpang tindih. */
  chips?: ComposerChip[];
  className?: string;
  style?: CSSProperties;
} & Pick<
  AriaAttributes,
  "aria-label" | "aria-controls" | "aria-expanded" | "aria-activedescendant" | "aria-describedby"
>;

export const ComposerEditor = forwardRef<ComposerEditorHandle, ComposerEditorProps>(
  function ComposerEditor(
    {
      value,
      onChange,
      onKeyDown,
      onPaste,
      onFocus,
      onBlur,
      disabled = false,
      placeholder,
      argPlaceholder,
      linkHint,
      chips = [],
      className,
      style,
      ...aria
    },
    ref,
  ) {
    const rootRef = useRef<HTMLDivElement>(null);
    const valueRef = useRef(value);
    const onChangeRef = useRef(onChange);
    const linkHintRef = useRef(linkHint);
    const composingRef = useRef(false);
    const chipsRef = useRef(chips);
    const iconRef = useRef<HTMLSpanElement>(null);
    /** Caret tujuan setelah perubahan berikutnya dirender (dari input user/undo). */
    const pendingCaretRef = useRef<number | null>(null);
    const caretBeforeRef = useRef<number | null>(null);
    const editKindRef = useRef<EditKind | null>(null);
    const prevValueRef = useRef(value);
    const historyRef = useRef({
      undo: [] as Snapshot[],
      redo: [] as Snapshot[],
      lastAt: 0,
      lastKind: null as EditKind | "external" | null,
    });
    valueRef.current = value;
    onChangeRef.current = onChange;
    linkHintRef.current = linkHint;
    chipsRef.current = chips;

    const emit = (next: string, caret: number, kind: EditKind, typedSpace = false, pasted = false) => {
      pendingCaretRef.current = caret;
      editKindRef.current = kind;
      onChangeRef.current({ value: next, caret, typedSpace, ...(pasted && { pasted }) });
    };

    /** Samakan DOM dengan `valueRef` bila strukturnya berbeda, lalu pulihkan caret. */
    const reconcile = () => {
      const root = rootRef.current;
      if (!root || composingRef.current) return;
      const current = valueRef.current;
      // Chip dihitung untuk `value` dari props; nilai lain (DOM mendahului render) menunggu render berikutnya.
      const shown = chipsRef.current;
      const segments = toParts(current, shown);
      const trailing = current.endsWith("\n") || shown.some((chip) => chip.end === current.length);
      const pending = pendingCaretRef.current;
      pendingCaretRef.current = null;
      if (domMatches(root, segments, trailing)) return;
      const focused = document.activeElement === root;
      renderInto(root, segments, trailing, linkHintRef.current, iconRef.current!);
      if (focused) placeCaret(root, Math.min(pending ?? current.length, current.length));
    };

    const recordHistory = () => {
      const previous = prevValueRef.current;
      if (value === previous) return;
      prevValueRef.current = value;
      const history = historyRef.current;
      const kind = editKindRef.current ?? "external";
      const caretBefore = caretBeforeRef.current ?? previous.length;
      editKindRef.current = null;
      caretBeforeRef.current = null;
      if (kind === "history") return;
      // Komposer dikosongkan dari luar (pesan terkirim): riwayat draf lama tidak dibawa.
      if (kind === "external" && value === "") {
        history.undo = [];
        history.redo = [];
        history.lastKind = null;
        return;
      }
      const now = Date.now();
      const coalesce =
        kind === "type" && history.lastKind === "type" && now - history.lastAt < COALESCE_MS;
      if (!coalesce) {
        history.undo.push({ value: previous, caret: caretBefore });
        if (history.undo.length > HISTORY_LIMIT) history.undo.shift();
      }
      history.redo = [];
      history.lastAt = now;
      history.lastKind = kind;
    };

    useLayoutEffect(() => {
      recordHistory();
      reconcile();
    });

    const currentSelection = () =>
      rootRef.current
        ? selectionIn(rootRef.current, valueRef.current.length)
        : { start: valueRef.current.length, end: valueRef.current.length };

    const insertText = (text: string, pasted = false) => {
      const { start, end } = currentSelection();
      const current = valueRef.current;
      caretBeforeRef.current = start;
      emit(current.slice(0, start) + text + current.slice(end), start + text.length, "edit", false, pasted);
    };

    /** Hapus rentang lewat kode (chip atomik tidak diserahkan ke browser). */
    const removeRange = (start: number, end: number) => {
      const current = valueRef.current;
      caretBeforeRef.current = end;
      emit(current.slice(0, start) + current.slice(end), start, "edit");
    };

    const touchesChip = (start: number, end: number) => chipsRef.current.some((chip) => start < chip.end && end > chip.start);

    /** Seleksi menyentuh chip: salin/potong/seret harus membawa teks sumber, bukan teks DOM chip. */
    const chipSelection = () => {
      const { start, end } = currentSelection();
      return touchesChip(start, end) ? { start, end, text: valueRef.current.slice(start, end) } : null;
    };

    /** Panah, Backspace, dan Delete di batas chip: chip diperlakukan sebagai satu karakter. */
    const handleChipKey = (event: KeyboardEvent<HTMLDivElement>) => {
      const root = rootRef.current;
      const shown = chipsRef.current;
      const selection = window.getSelection();
      if (!root || !shown.length || !selection?.focusNode || !selection.anchorNode || !root.contains(selection.focusNode)) return;
      const { start, end } = currentSelection();
      const collapsed = start === end;
      if (event.key === "Backspace" || event.key === "Delete") {
        if (!collapsed) {
          if (!touchesChip(start, end)) return;
          event.preventDefault();
          removeRange(start, end);
          return;
        }
        const chip = shown.find((item) => start === (event.key === "Backspace" ? item.end : item.start));
        if (!chip) return;
        event.preventDefault();
        removeRange(chip.start, chip.end);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const left = event.key === "ArrowLeft";
      if (!left && event.key !== "ArrowRight") return;
      if (!collapsed && !event.shiftKey) return;
      const focus = offsetOf(root, selection.focusNode, selection.focusOffset);
      const chip = shown.find((item) => focus === (left ? item.end : item.start));
      if (!chip) return;
      event.preventDefault();
      const target = left ? chip.start : chip.end;
      select(root, event.shiftKey ? offsetOf(root, selection.anchorNode, selection.anchorOffset) : target, target);
    };

    const travel = (direction: "undo" | "redo") => {
      const history = historyRef.current;
      const snapshot = (direction === "undo" ? history.undo : history.redo).pop();
      if (!snapshot) return;
      const back: Snapshot = { value: valueRef.current, caret: currentSelection().start };
      (direction === "undo" ? history.redo : history.undo).push(back);
      history.lastKind = "history";
      emit(snapshot.value, snapshot.caret, "history");
    };

    const syncFromDom = (inputType?: string, data?: string | null) => {
      const root = rootRef.current;
      if (!root || composingRef.current) return;
      const next = readText(root);
      const caret = selectionIn(root, next.length).end;
      if (next === valueRef.current) {
        // Teks sama tapi DOM bisa berubah bentuk (mis. <br> sisa hapus): rapikan tanpa render ulang React.
        pendingCaretRef.current = caret;
        reconcile();
        return;
      }
      const typedChar = inputType === "insertText" && !!data && !/\s/.test(data);
      emit(next, caret, typedChar ? "type" : "edit", inputType === "insertText" && data === " ");
    };

    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      const handleBeforeInput = (event: InputEvent) => {
        const type = event.inputType;
        if (type.startsWith("format")) {
          event.preventDefault();
          return;
        }
        if (type === "historyUndo" || type === "historyRedo") {
          event.preventDefault();
          travel(type === "historyUndo" ? "undo" : "redo");
          return;
        }
        if (type === "insertParagraph" || type === "insertLineBreak") {
          event.preventDefault();
          insertText("\n");
          return;
        }
        if (type === "insertFromDrop") {
          event.preventDefault();
          const text = event.dataTransfer?.getData("text/plain");
          if (text) insertText(text.replace(/\r\n?/g, "\n"), true);
          return;
        }
        if (caretBeforeRef.current === null) caretBeforeRef.current = currentSelection().start;
      };
      root.addEventListener("beforeinput", handleBeforeInput);
      return () => root.removeEventListener("beforeinput", handleBeforeInput);
      // Handler memakai ref; cukup dipasang sekali.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(
      () =>
        subscribeFavicons(() => {
          rootRef.current?.querySelectorAll<HTMLElement>(`[${LINK_ATTR}]`).forEach(applyFavicon);
        }),
      [],
    );

    useImperativeHandle(ref, () => ({
      focus: () => rootRef.current?.focus(),
      getSelection: currentSelection,
      setCaret: (offset) => {
        const root = rootRef.current;
        if (root && document.activeElement === root) placeCaret(root, offset);
      },
    }));

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(event);
      if (event.defaultPrevented || event.nativeEvent.isComposing) return;
      handleChipKey(event);
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && !event.altKey && (key === "z" || key === "y")) {
        event.preventDefault();
        travel(key === "y" || event.shiftKey ? "redo" : "undo");
      }
    };

    const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
      onPaste?.(event);
      if (event.defaultPrevented) return;
      event.preventDefault();
      const text = event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n");
      if (text) insertText(text, true);
    };

    const handleCopy = (event: ClipboardEvent<HTMLDivElement>) => {
      const taken = chipSelection();
      if (!taken) return;
      event.preventDefault();
      event.clipboardData.setData("text/plain", taken.text);
      if (event.type === "cut" && !disabled) removeRange(taken.start, taken.end);
    };

    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
      const clicked = (event.target as HTMLElement).closest<HTMLElement>(`[${CHIP_ATTR}]`);
      const shown = clicked && chipsRef.current[[...rootRef.current!.querySelectorAll(`[${CHIP_ATTR}]`)].indexOf(clicked)];
      if (shown && rootRef.current && !disabled) {
        select(rootRef.current, shown.start, shown.end);
        return;
      }
      if (!event.ctrlKey && !event.metaKey) return;
      const link = (event.target as HTMLElement).closest<HTMLElement>(`[${LINK_ATTR}]`);
      if (!link?.dataset.href) return;
      event.preventDefault();
      window.open(link.dataset.href, "_blank", "noopener,noreferrer");
    };

    return (
      <>
      <span ref={iconRef} hidden>
        {chips.map((chip) => (
          <span key={chip.start}>
            {chip.providerId ? <ProviderLogo providerId={chip.providerId} /> : <chip.command.icon aria-hidden />}
          </span>
        ))}
      </span>
      <div
        ref={rootRef}
        role="textbox"
        aria-multiline="true"
        aria-placeholder={argPlaceholder ?? placeholder}
        aria-disabled={disabled || undefined}
        {...aria}
        contentEditable={!disabled}
        suppressContentEditableWarning
        tabIndex={disabled ? -1 : 0}
        spellCheck={false}
        data-composer-input=""
        data-placeholder={placeholder}
        data-arg-placeholder={argPlaceholder}
        onInput={(event) => {
          const native = event.nativeEvent as InputEvent;
          if (native.isComposing) return;
          syncFromDom(native.inputType, native.data);
        }}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
          syncFromDom("insertCompositionText");
        }}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onFocus={onFocus}
        onBlur={onBlur}
        onClick={handleClick}
        onCopy={handleCopy}
        onCut={handleCopy}
        onDragStart={(event) => {
          const taken = chipSelection();
          if (taken) event.dataTransfer.setData("text/plain", taken.text);
        }}
        className={className}
        style={argPlaceholder ? ({ ...style, "--composer-arg": JSON.stringify(argPlaceholder) } as CSSProperties) : style}
      />
      </>
    );
  },
);
