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
} from "react";
import { splitLinks, type TextSegment } from "@/lib/link-detect";
import { ensureFavicon, faviconStatus, faviconUrl, faviconsAvailable, subscribeFavicons } from "@/lib/favicon-cache";

// Editor teks polos berbasis contentEditable untuk Chat Composer (Phase 214, Inline Link Favicon).
// Sumber kebenaran tetap string `value` + offset caret, sehingga util composer-list (list otomatis,
// Tab, deteksi indent) bekerja seperti di textarea. DOM hanya berisi teks (`white-space: pre-wrap`)
// dan <span data-composer-link> per URL; favicon digambar lewat ::before (bukan node), jadi offset
// caret, salin-tempel, dan pembaca layar hanya melihat teks URL.

export type ComposerEditorHandle = {
  focus: () => void;
  /** Seleksi saat ini sebagai offset di `value` (ujung teks bila fokus di luar editor). */
  getSelection: () => { start: number; end: number };
  /** Letakkan caret pada offset; diabaikan bila editor tidak sedang fokus. */
  setCaret: (offset: number) => void;
};

export type ComposerChange = { value: string; caret: number; typedSpace: boolean };

type Snapshot = { value: string; caret: number };
type EditKind = "type" | "edit" | "history";

const LINK_ATTR = "data-composer-link";
const TRAILING_ATTR = "data-composer-trailing";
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
  range.setEnd(node, offset);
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

function placeCaret(root: HTMLElement, offset: number) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let placed = false;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (remaining <= node.data.length) {
      range.setStart(node, remaining);
      placed = true;
      break;
    }
    remaining -= node.data.length;
  }
  if (!placed) {
    const trailing =
      root.lastChild instanceof HTMLElement && root.lastChild.hasAttribute(TRAILING_ATTR);
    range.setStart(root, root.childNodes.length - (trailing ? 1 : 0));
  }
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function applyFavicon(span: HTMLElement) {
  const domain = span.getAttribute(LINK_ATTR) ?? "";
  span.dataset.favicon = faviconsAvailable() && faviconStatus(domain) !== "error" ? "image" : "fallback";
  if (faviconsAvailable()) span.style.setProperty("--composer-favicon", `url("${faviconUrl(domain)}")`);
}

/** DOM sudah mencerminkan `segments` persis? Bila ya, tak perlu dibangun ulang (caret aman). */
function domMatches(root: HTMLElement, segments: TextSegment[], trailingNewline: boolean): boolean {
  const nodes = root.childNodes;
  if (nodes.length !== segments.length + (trailingNewline ? 1 : 0)) return false;
  const segmentsMatch = segments.every((segment, index) => {
    const node = nodes[index];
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
  if (!trailingNewline) return true;
  const last = nodes[nodes.length - 1];
  return last instanceof HTMLElement && last.hasAttribute(TRAILING_ATTR);
}

function renderInto(
  root: HTMLElement,
  segments: TextSegment[],
  trailingNewline: boolean,
  linkHint: string,
) {
  const fragment = document.createDocumentFragment();
  for (const segment of segments) {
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
  // `pre-wrap` tidak menampilkan baris kosong untuk "\n" terakhir; <br> penanda membuatnya terlihat.
  if (trailingNewline) {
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
  /** Tooltip pada link di dalam editor (cara membukanya). */
  linkHint: string;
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
      linkHint,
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

    const emit = (next: string, caret: number, kind: EditKind, typedSpace = false) => {
      pendingCaretRef.current = caret;
      editKindRef.current = kind;
      onChangeRef.current({ value: next, caret, typedSpace });
    };

    /** Samakan DOM dengan `valueRef` bila strukturnya berbeda, lalu pulihkan caret. */
    const reconcile = () => {
      const root = rootRef.current;
      if (!root || composingRef.current) return;
      const current = valueRef.current;
      const segments = splitLinks(current);
      const trailingNewline = current.endsWith("\n");
      const pending = pendingCaretRef.current;
      pendingCaretRef.current = null;
      if (domMatches(root, segments, trailingNewline)) return;
      const focused = document.activeElement === root;
      renderInto(root, segments, trailingNewline, linkHintRef.current);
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

    const insertText = (text: string) => {
      const { start, end } = currentSelection();
      const current = valueRef.current;
      caretBeforeRef.current = start;
      emit(current.slice(0, start) + text + current.slice(end), start + text.length, "edit");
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
          if (text) insertText(text.replace(/\r\n?/g, "\n"));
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
      if (text) insertText(text);
    };

    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const link = (event.target as HTMLElement).closest<HTMLElement>(`[${LINK_ATTR}]`);
      if (!link?.dataset.href) return;
      event.preventDefault();
      window.open(link.dataset.href, "_blank", "noopener,noreferrer");
    };

    return (
      <div
        ref={rootRef}
        role="textbox"
        aria-multiline="true"
        aria-placeholder={placeholder}
        aria-disabled={disabled || undefined}
        {...aria}
        contentEditable={!disabled}
        suppressContentEditableWarning
        tabIndex={disabled ? -1 : 0}
        spellCheck={false}
        data-composer-input=""
        data-placeholder={placeholder}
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
        className={className}
        style={style}
      />
    );
  },
);
