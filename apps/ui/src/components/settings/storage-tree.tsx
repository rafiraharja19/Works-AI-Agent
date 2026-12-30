import { memo, useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ChevronDown, ChevronRight, Circle, Cpu, Database, Diamond, ExternalLink, File, Folder, FolderOpen, GitBranch, Lock } from "lucide-react";
import { Badge, Checkbox } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { notify } from "@/lib/notify";
import { folderState, sizeText, leavesOf, STATUS_LABEL, totalSize, type CheckState, type CompactView, type SortBy, type StorageNode, type TreeRow } from "@/lib/storage";
import { cn } from "@/lib/utils";

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_84px_118px] items-center gap-2 max-md:grid-cols-[minmax(0,1fr)_70px_28px]";

export type CompactProps = { view: CompactView; busy: boolean; onCompact: () => void };

type TreeProps = {
  rows: TreeRow[];
  selected: ReadonlySet<string>;
  locked: boolean;
  sort: SortBy;
  onSort: (sort: SortBy) => void;
  onCheck: (node: StorageNode) => void;
  onOpen: (node: StorageNode) => void;
  compact?: CompactProps;
  empty: string;
};

/** Pohon folder (works-design §11): satu `role="tree"` datar dengan `aria-level`; panah, Home/End, Spasi (centang), Enter (buka). */
export function StorageTree({ rows, selected, locked, sort, onSort, onCheck, onOpen, compact, empty }: TreeProps) {
  const box = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const current = rows.some((row) => row.node.id === cursor) ? cursor : (rows[0]?.node.id ?? null);

  // Satu penangan untuk semua baris supaya baris yang tidak berubah tidak digambar ulang.
  const latest = useRef({ rows, locked, onCheck, onOpen });
  latest.current = { rows, locked, onCheck, onOpen };
  const focusRow = useCallback((id: string) => {
    setCursor(id);
    box.current?.querySelector<HTMLElement>(`[data-row="${id}"]`)?.focus();
  }, []);
  const onKey = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, id: string) => {
      const { rows, locked, onCheck, onOpen } = latest.current;
      const at = rows.findIndex((row) => row.node.id === id);
      const row = rows[at];
      if (!row) return;
      const go = (index: number) => {
        const next = rows[index];
        if (next) focusRow(next.node.id);
      };
      const actions: Record<string, () => void> = {
        ArrowDown: () => go(at + 1),
        ArrowUp: () => go(at - 1),
        Home: () => go(0),
        End: () => go(rows.length - 1),
        ArrowRight: () => (!row.open ? onOpen(row.node) : row.node.children ? go(at + 1) : undefined),
        ArrowLeft: () => (row.open ? onOpen(row.node) : row.parent ? focusRow(row.parent) : undefined),
        Enter: () => onOpen(row.node),
        " ": () => (locked ? undefined : onCheck(row.node)),
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    },
    [focusRow],
  );
  const click = useCallback((node: StorageNode) => {
    setCursor(node.id);
    latest.current.onOpen(node);
  }, []);
  const check = useCallback((node: StorageNode) => {
    if (!latest.current.locked) latest.current.onCheck(node);
  }, []);

  const head = (value: SortBy, label: string, className: string) => (
    <UnstyledButton type="button" aria-pressed={sort === value} aria-label={`Sort by ${label.toLowerCase()}`} onClick={() => onSort(value)} className={cn("inline-flex min-h-7 cursor-pointer items-center gap-1", className)}>
      {label}
      {sort === value ? <ArrowDown aria-hidden="true" className="icon-sm" /> : null}
    </UnstyledButton>
  );

  return (
    <div className="overflow-hidden rounded-card border border-border bg-grouped-card px-3 pb-2 text-callout">
      <div className={cn(COLUMNS, "border-b border-border text-footnote text-muted-foreground")}>
        {head("name", "Name", "justify-self-start pl-10")}
        {head("size", "Size", "justify-self-end")}
        <span className="max-md:sr-only">Status</span>
      </div>
      <div role="tree" aria-label="Files and folders" aria-multiselectable="true" ref={box}>
        {rows.map((row) => (
          <Row
            key={row.node.id}
            row={row}
            state={folderState(row.node, selected)}
            tabbable={row.node.id === current}
            locked={locked}
            onKey={onKey}
            onClick={click}
            onCheck={check}
            onFocus={setCursor}
          >
            {row.open && !row.node.children ? <Detail row={row} compact={compact} /> : null}
          </Row>
        ))}
      </div>
      {rows.length ? null : <p className="py-5 text-center text-muted-foreground">{empty}</p>}
    </div>
  );
}

type RowProps = {
  row: TreeRow;
  state: CheckState;
  tabbable: boolean;
  locked: boolean;
  onKey: (event: KeyboardEvent<HTMLDivElement>, id: string) => void;
  onClick: (node: StorageNode) => void;
  onCheck: (node: StorageNode) => void;
  onFocus: (id: string) => void;
  children: ReactNode;
};

function iconFor({ node, open, top }: TreeRow) {
  if (node.children) return open ? FolderOpen : Folder;
  if (top === "Coding task copies") return GitBranch;
  if (top === "Local models") return Cpu;
  return node.status === "keep" && node.name.endsWith(".db") ? Database : File;
}

const Row = memo(function Row({ row, state, tabbable, locked, onKey, onClick, onCheck, onFocus, children }: RowProps) {
  const { node, depth, open } = row;
  const folder = !!node.children;
  const Icon = iconFor(row);
  const safe = folder ? totalSize(leavesOf(node).filter((leaf) => leaf.status === "safe")) : 0;
  const status = folder ? (safe ? `${sizeText(safe)} safe` : "") : STATUS_LABEL[node.status ?? "keep"];
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <>
      <div
        role="treeitem"
        data-row={node.id}
        aria-level={depth + 1}
        aria-expanded={open}
        aria-checked={state === null ? undefined : state === "all" ? true : state === "some" ? "mixed" : false}
        aria-disabled={locked || undefined}
        aria-label={[node.name, sizeText(node.size), status, folder && state !== null ? "checkbox selects safe items only" : ""].filter(Boolean).join(", ")}
        tabIndex={tabbable ? 0 : -1}
        onKeyDown={(event) => event.target === event.currentTarget && onKey(event, node.id)}
        onFocus={() => onFocus(node.id)}
        onClick={() => onClick(node)}
        className={cn(COLUMNS, "min-h-9 cursor-pointer border-b border-border [contain-intrinsic-size:auto_36px] [content-visibility:auto]", depth === 0 && "font-semibold")}
      >
        <span className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: depth * 20 }}>
          {folder ? <Chevron aria-hidden="true" className="icon-sm shrink-0 text-muted-foreground" /> : <span className="icon-sm shrink-0" />}
          {state === null ? (
            <span className="inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground" title={folder ? "Nothing safe to select here" : "Kept by Works"}>
              {folder ? null : <Lock aria-hidden="true" className="icon-sm" />}
            </span>
          ) : (
            // Baris sendiri yang membawa `aria-checked`; kotak ini hanya sasaran tetikus, jadi `inert`.
            <span
              data-check=""
              className="-m-1.5 inline-flex shrink-0 p-1.5"
              onClick={(event) => {
                event.stopPropagation();
                onCheck(node);
              }}
            >
              <span inert aria-hidden="true" className="inline-flex h-5">
                <Checkbox bare checked={state === "all"} indeterminate={state === "some"} disabled={locked} onChange={() => {}} />
              </span>
            </span>
          )}
          <Icon aria-hidden="true" className="icon-sm shrink-0 text-muted-foreground" />
          <span className="truncate" title={node.name}>{node.name}</span>
        </span>
        <span className="justify-self-end whitespace-nowrap tabular-nums">{sizeText(node.size)}</span>
        {folder ? (
          <span className="truncate text-footnote font-normal text-muted-foreground max-md:invisible">{status}</span>
        ) : (
          <span className="min-w-0 font-normal">
            <Badge tone={node.status === "safe" ? "good" : node.status === "check" ? "warn" : "neutral"}>
              {node.status === "safe" ? <Circle aria-hidden="true" className="mr-1 size-2 fill-current max-md:mr-0" /> : null}
              {node.status === "check" ? <Diamond aria-hidden="true" className="mr-1 size-2 fill-current max-md:mr-0" /> : null}
              <span className={cn(node.status !== "keep" && "max-md:sr-only")}>{status}</span>
            </Badge>
          </span>
        )}
      </div>
      {children}
    </>
  );
});

/** Commit atau perubahan yang tidak bisa dipulihkan ditulis merah, sisanya oranye. */
export const lossClass = (permanent: boolean) => (permanent ? "text-destructive-text" : "text-warning");

async function showInFolder(location: string) {
  const open = (path: string) => window.works?.desktop?.openFolder(path).catch(() => "failed");
  // Lokasi bisa berupa berkas: bila bukan folder, buka folder induknya.
  if ((await open(location)) && (await open(location.replace(/[\\/][^\\/]*$/, "")))) notify.error("Could not open the folder.");
}

function Detail({ row: { node, depth, top }, compact }: { row: TreeRow; compact?: CompactProps }) {
  const database = compact && top === "Works data" && depth === 1 && node.status === "keep" && node.name.endsWith(".db") ? compact : null;
  const running = database && (database.busy || database.view.state === "running");
  return (
    <div role="group" aria-label={`Details of ${node.name}`} className="flex flex-col items-start gap-1.5 border-b border-border py-2.5 pr-2 text-footnote" style={{ paddingLeft: depth * 20 + 40 }}>
      {node.reason ? <p>{node.reason}</p> : null}
      {node.count !== undefined ? <p className="text-muted-foreground">{node.count.toLocaleString("en-US")} items</p> : null}
      {node.loses ? <p className={lossClass(top === "Coding task copies")}>If you clean it: {node.loses}</p> : null}
      {database && database.view.reclaimable_bytes > 0 ? <p>{sizeText(database.view.reclaimable_bytes)} inside is empty space left by deleted chats.</p> : null}
      {database?.view.state === "error" && database.view.message ? <p className="text-destructive-text">{database.view.message}</p> : null}
      {node.location ? <code className="max-w-full break-all font-mono text-muted-foreground">{node.location}</code> : null}
      <div className="flex flex-wrap gap-1.5">
        {database ? (
          <Button variant="secondary" size={24} disabled={!!running} onClick={database.onCompact}>
            {running ? "Compacting…" : "Compact"}
          </Button>
        ) : null}
        {node.location && window.works?.desktop ? (
          <Button variant="secondary" size={24} onClick={() => void showInFolder(node.location!)}>
            <ExternalLink aria-hidden="true" />
            Show in folder
          </Button>
        ) : null}
      </div>
    </div>
  );
}
