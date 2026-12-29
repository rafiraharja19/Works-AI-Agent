// Editor CSV (34.19e): tabel milik Works, dimuat hanya saat mode edit dibuka. Antarmukanya sama dengan editor Word,
// jadi simpan, bentrok, tutup tab, dan Quit ditangani `lib/docx-edit.ts`.
import { Redo2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@/components/ui/button";
import { cellValue, encodeCsv, parseCsvDocument, setCell, type CsvDocument, type CsvEncoding } from "@/lib/csv-document";
import { DELIMITER_NAMES } from "@/lib/office-native";

const ENCODING_NAMES: Record<CsvEncoding, string> = { "utf-8": "UTF-8", "utf-16le": "UTF-16 LE", "utf-16be": "UTF-16 BE", "windows-1252": "Windows-1252", unknown: "Unknown encoding" };
const ROW = 22;
const WIDTH = 120;
const GUTTER = 48;
const OVERSCAN = 5;

type Cell = { row: number; column: number };
type Change = Cell & { before: string; after: string };
/** Satu sesi ketik; tiap ketikan langsung masuk dokumen, sehingga Save tidak pernah kehilangan draf. */
type Draft = Cell & { before: string; crlf: boolean; where: "cell" | "bar" };

const columnName = (index: number): string => (index < 26 ? "" : columnName(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26));
const address = ({ row, column }: Cell) => `${columnName(column)}${row + 1}`;
/** Textarea hanya mengenal LF. */
const lines = (value: string) => value.replace(/\r\n?/g, "\n");
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);

function CsvGrid({ doc, name, onChange, onReady }: { doc: CsvDocument; name: string; onChange(): void; onReady(): void }) {
  const rows = doc.rows.length;
  const columns = doc.columns;
  const [selected, setSelected] = useState<Cell>({ row: 0, column: 0 });
  const [draft, setDraft] = useState<Draft | null>(null);
  const live = useRef<Draft | null>(null);
  const [history, setHistory] = useState<{ done: Change[]; undone: Change[] }>({ done: [], undone: [] });
  const [, setVersion] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState({ top: 0, left: 0, width: 800, height: 600 });
  const grid = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const height = ROW * zoom;
  const width = WIDTH * zoom;
  const empty = !rows || !columns;

  // Badan berkurung: nilai balik `onReady` (sesi yang sudah dibuang memberi `false`) akan dipanggil React sebagai cleanup.
  useEffect(() => {
    onReady();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tab yang tidak aktif melepas elemen editor; saat dipasang lagi posisi gulir browser kembali ke nol.
  const kept = useRef(view);
  kept.current = view;
  useEffect(() => {
    const node = grid.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!node.clientHeight) return;
      node.scrollTop = kept.current.top;
      node.scrollLeft = kept.current.left;
      setView((now) => ({ ...now, width: node.clientWidth, height: node.clientHeight }));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const box = editor.current;
    if (!box || draft?.where !== "cell") return;
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }, [draft?.where, draft?.row, draft?.column]);

  const write = (cell: Cell, value: string) => {
    if (cellValue(doc, cell.row, cell.column) === value) return;
    setCell(doc, cell.row, cell.column, value);
    setVersion((version) => version + 1);
    onChange();
  };

  const commit = () => {
    const session = live.current;
    if (!session) return;
    live.current = null;
    setDraft(null);
    const after = cellValue(doc, session.row, session.column);
    if (after !== session.before) setHistory(({ done }) => ({ done: [...done, { row: session.row, column: session.column, before: session.before, after }], undone: [] }));
  };

  const cancel = () => {
    const session = live.current;
    if (!session) return;
    live.current = null;
    setDraft(null);
    write(session, session.before);
  };

  const begin = (cell: Cell, where: Draft["where"], start?: string) => {
    commit();
    if (empty) return;
    const before = cellValue(doc, cell.row, cell.column);
    live.current = { row: cell.row, column: cell.column, before, crlf: before.includes("\r\n"), where };
    setDraft(live.current);
    if (start !== undefined) write(cell, start);
  };

  const type = (text: string) => {
    const session = live.current;
    if (session) write(session, session.crlf ? text.replaceAll("\n", "\r\n") : text);
  };

  /** Pilih sel dan gulir sampai terlihat. */
  const select = (row: number, column: number) => {
    const next = { row: Math.max(0, Math.min(rows - 1, row)), column: Math.max(0, Math.min(columns - 1, column)) };
    setSelected(next);
    const reveal = (start: number, size: number, offset: number, room: number) => (start < offset ? start : Math.max(offset, start + size - room));
    const top = reveal(next.row * height, height, view.top, view.height - height);
    const left = reveal(next.column * width, width, view.left, view.width - GUTTER);
    if (grid.current) {
      grid.current.scrollTop = top;
      grid.current.scrollLeft = left;
    }
    setView((now) => ({ ...now, top, left }));
  };

  const replay = (from: "done" | "undone") => {
    commit();
    setHistory((now) => {
      const change = now[from].at(-1);
      if (!change) return now;
      return from === "done"
        ? { done: now.done.slice(0, -1), undone: [...now.undone, change] }
        : { done: [...now.done, change], undone: now.undone.slice(0, -1) };
    });
    const change = history[from].at(-1);
    if (!change) return;
    write(change, from === "done" ? change.before : change.after);
    select(change.row, change.column);
  };

  const backToGrid = () => grid.current?.focus();

  const gridKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== grid.current) return;
    const control = (event.ctrlKey || event.metaKey) && !event.getModifierState("AltGraph");
    const { row, column } = selected;
    const page = Math.max(1, Math.floor(view.height / height) - 2);
    const key = event.key;
    const to = (nextRow: number, nextColumn: number) => () => select(nextRow, nextColumn);
    const act: (() => void) | undefined = control
      ? {
          z: () => replay(event.shiftKey ? "undone" : "done"),
          y: () => replay("undone"),
          home: to(0, 0),
          end: to(rows - 1, columns - 1),
        }[key.toLowerCase()]
      : {
          ArrowUp: to(row - 1, column),
          ArrowDown: to(row + 1, column),
          ArrowLeft: to(row, column - 1),
          ArrowRight: to(row, column + 1),
          Home: to(row, 0),
          End: to(row, columns - 1),
          PageUp: to(row - page, column),
          PageDown: to(row + page, column),
          Enter: () => begin(selected, "cell"),
          F2: () => begin(selected, "cell"),
          Delete: () => clear(),
          Backspace: () => clear(),
        }[key] ?? (key.length === 1 && !event.altKey ? () => begin(selected, "cell", key) : undefined);
    // AltGr (mis. `@` atau `€` di papan ketik Eropa) datang sebagai Ctrl+Alt.
    const symbol = !act && key.length === 1 && event.getModifierState("AltGraph") ? () => begin(selected, "cell", key) : undefined;
    if (!act && !symbol) return;
    event.preventDefault();
    event.stopPropagation();
    (act ?? symbol)!();
  };

  const clear = () => {
    begin(selected, "cell", "");
    commit();
    backToGrid();
  };

  const editorKeys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    const { row, column } = selected;
    let move: Cell | null = null;
    if (event.key === "Escape") cancel();
    else if (event.key === "Enter" && event.altKey) {
      event.preventDefault();
      const box = event.currentTarget;
      box.setRangeText("\n", box.selectionStart, box.selectionEnd, "end");
      type(box.value);
      return;
    } else if (event.key === "Enter" && !event.shiftKey) move = { row: row + 1, column };
    else if (event.key === "Tab") move = { row, column: column + (event.shiftKey ? -1 : 1) };
    else return;
    event.preventDefault();
    event.stopPropagation();
    if (move) {
      commit();
      select(move.row, move.column);
    }
    backToGrid();
  };

  const value = empty ? "" : cellValue(doc, selected.row, selected.column);
  const first = Math.max(0, Math.floor(view.top / height) - OVERSCAN);
  const last = Math.min(rows, Math.ceil((view.top + view.height) / height) + OVERSCAN);
  const firstColumn = Math.max(0, Math.floor(view.left / width) - OVERSCAN);
  const lastColumn = Math.min(columns, Math.ceil((view.left + view.width) / width) + OVERSCAN);
  // shortcut: tinggi gulir tidak dipetakan; di atas ±1,5 juta baris (baris nyaris kosong) ujungnya tidak terjangkau.
  const total = { width: GUTTER + columns * width, height: (rows + 1) * height };
  const cellId = (cell: Cell) => `csv-${address(cell)}`;
  const header = "absolute flex items-center justify-center border-r border-b border-border bg-surface-2 text-muted-foreground";

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <div role="toolbar" aria-label="Editing" className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1">
        <Button variant="plain" size={24} square aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!history.done.length && !draft} onClick={() => replay("done")}>
          <Undo2 aria-hidden />
        </Button>
        <Button variant="plain" size={24} square aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!history.undone.length} onClick={() => replay("undone")}>
          <Redo2 aria-hidden />
        </Button>
        <span className="min-w-0 flex-1 truncate pl-1 text-footnote text-muted-foreground">CSV stores values only. Every cell stays text, so 00127 keeps its zeros.</span>
      </div>
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1 text-callout">
        <span className="min-w-12 font-semibold tabular-nums">{empty ? "" : address(selected)}</span>
        <span aria-hidden className="italic text-muted-foreground">fx</span>
        <textarea
          aria-label="Cell value"
          rows={1}
          spellCheck={false}
          disabled={empty}
          className="min-w-0 flex-1 resize-none bg-transparent px-1 text-callout"
          value={lines(value)}
          onFocus={() => live.current?.where !== "bar" && begin(selected, "bar")}
          onBlur={() => live.current?.where === "bar" && commit()}
          onChange={(event) => {
            if (live.current?.where !== "bar") begin(selected, "bar");
            type(event.target.value);
          }}
          onKeyDown={editorKeys}
        />
      </div>
      <div
        ref={grid}
        role="grid"
        tabIndex={0}
        data-theme="light"
        aria-label={`Sheet ${name}, cell ${empty ? "none" : address(selected)}`}
        aria-rowcount={rows + 1}
        aria-colcount={columns + 1}
        aria-activedescendant={empty ? undefined : cellId(selected)}
        className="relative min-h-0 flex-1 overflow-auto bg-background text-foreground"
        style={{ fontFamily: "Calibri, Carlito, 'Segoe UI', sans-serif", fontSize: 13 * zoom, colorScheme: "light" }}
        onKeyDown={gridKeys}
        onScroll={(event) => {
          const { scrollTop: top, scrollLeft: left, clientWidth, clientHeight } = event.currentTarget;
          setView((now) => ({ top, left, width: clientWidth || now.width, height: clientHeight || now.height }));
        }}
      >
        {empty && <p className="p-3 text-muted-foreground">This file is empty.</p>}
        <div className="relative" style={total}>
          {range(first, last).map((row) => (
            <div key={row} role="row" aria-rowindex={row + 2} className="absolute left-0" style={{ top: (row + 1) * height, height, width: total.width }}>
              {range(firstColumn, lastColumn).map((column) => {
                const on = row === selected.row && column === selected.column;
                const text = cellValue(doc, row, column);
                return (
                  <div
                    key={column}
                    id={cellId({ row, column })}
                    data-cell={address({ row, column })}
                    role="gridcell"
                    aria-colindex={column + 2}
                    aria-selected={on}
                    className={`absolute top-0 truncate whitespace-pre border-r border-b border-border px-1.5 ${on ? "outline-2 -outline-offset-2 outline-primary" : ""}`}
                    style={{ left: GUTTER + column * width, width, height, lineHeight: `${height}px` }}
                    onClick={() => {
                      commit();
                      select(row, column);
                      backToGrid();
                    }}
                    onDoubleClick={() => {
                      select(row, column);
                      begin({ row, column }, "cell");
                    }}
                  >
                    {lines(text).replaceAll("\n", "↵")}
                  </div>
                );
              })}
              {draft?.where === "cell" && draft.row === row && (
                <textarea
                  ref={editor}
                  aria-label={`Cell ${address(draft)}`}
                  spellCheck={false}
                  className="absolute top-0 resize-none whitespace-pre border border-primary bg-background px-1.5"
                  style={{ left: GUTTER + draft.column * width, width: width * 1.5, height: height * Math.min(6, lines(value).split("\n").length), lineHeight: `${height - 2}px` }}
                  value={lines(cellValue(doc, draft.row, draft.column))}
                  onChange={(event) => type(event.target.value)}
                  onBlur={() => live.current?.where === "cell" && commit()}
                  onKeyDown={editorKeys}
                />
              )}
              <div role="rowheader" className={`${header} sticky! left-0 top-0 ${row === selected.row ? "font-semibold text-foreground" : ""}`} style={{ position: "sticky", width: GUTTER, height }}>
                {row + 1}
              </div>
            </div>
          ))}
          <div role="row" aria-rowindex={1} className="sticky top-0" style={{ height, width: total.width }}>
            {range(firstColumn, lastColumn).map((column) => (
              <div key={column} role="columnheader" aria-colindex={column + 2} className={`${header} top-0 ${column === selected.column ? "font-semibold text-foreground" : ""}`} style={{ left: GUTTER + column * width, width, height }}>
                {columnName(column)}
              </div>
            ))}
            <div aria-hidden className={`${header} sticky! left-0 top-0`} style={{ position: "sticky", width: GUTTER, height }} />
          </div>
        </div>
      </div>
      <div className="flex min-h-9 shrink-0 items-center gap-2 border-t border-border px-2 text-footnote text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{`CSV · ${DELIMITER_NAMES[doc.delimiter]} · ${ENCODING_NAMES[doc.encoding]}`}</span>
        <Button variant="plain" size={24} square aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((now) => Math.max(0.5, now - 0.25))}>
          <ZoomOut aria-hidden />
        </Button>
        <span className="min-w-11 text-center tabular-nums text-foreground">{`${Math.round(zoom * 100)}%`}</span>
        <Button variant="plain" size={24} square aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom((now) => Math.min(2, now + 0.25))}>
          <ZoomIn aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function mountEditor(host: HTMLElement, name: string, bytes: Uint8Array, events: { onChange(): void; onReady(): void; onFail(code?: "unclosed_quote"): void; onSave(): void }) {
  const doc = parseCsvDocument(bytes);
  const root = createRoot(host);
  // Kegagalan dilaporkan sesudah pemanggil selesai memasang lapisan ini.
  if (doc && !doc.unclosed) root.render(<CsvGrid doc={doc} name={name} onChange={events.onChange} onReady={events.onReady} />);
  else setTimeout(() => events.onFail(doc ? "unclosed_quote" : undefined));
  return {
    save: (copy = false) => Promise.resolve(doc && encodeCsv(doc, copy)),
    destroy: () => queueMicrotask(() => root.unmount()),
  };
}
