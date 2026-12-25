import { useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AppWindow, ArrowDown, ChevronDown, ChevronRight, Cog, Globe, RefreshCw, Square, Terminal, TriangleAlert, Monitor, X } from "lucide-react";

import { IconButton } from "@/components/icon-button";
import { BrandLogo, hasBrandLogo } from "@/components/provider-logo";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { ApiError } from "@/lib/api";
import { useBotTeams } from "@/lib/bot-teams-api";
import { confirmAction } from "@/lib/confirm";
import { notify } from "@/lib/notify";
import {
  GROUP_LABELS,
  buildTree,
  formatCpu,
  formatMemory,
  loadResourceView,
  memoryTone,
  readResources,
  saveResourceView,
  stopResource,
  stopUnusedResources,
  type PcData,
  type PcRow,
  type ResourceGroup,
  type ResourceRow,
  type ResourceView,
  type TreeNode,
  type WorksData,
} from "@/lib/resources";
import { terminalTabByPty } from "@/lib/terminal/session";
import { cn } from "@/lib/utils";
import { activateWorkspaceTab, collectLiveTabsByTeam, findGroupIdForTab, getTeamLayout, switchTeam } from "@/lib/workspace";

const POLL_MS = 2000; // rencana §5: angka diperbarui tiap 2 detik selama panel terbuka
const SMALL_PROGRAM = 100 * 1024 ** 2;

type SortKey = "name" | "cpu" | "memory";
type Sortable = { key: string; label: string; cpu: number | null; memory: number; children?: Sortable[] };
type Values = Map<string, { cpu: number; memory: number }>;

const flatten = (nodes: Sortable[]): Sortable[] => nodes.flatMap((node) => [node, ...flatten(node.children ?? [])]);

/** Urutan baris hanya berubah saat panel dibuka, urutan diganti, atau ada baris masuk/keluar: angka yang dipakai mengurutkan dibekukan. */
function useStableSort(nodes: Sortable[], sort: SortKey) {
  const all = flatten(nodes);
  const signature = `${sort}|${all.map((node) => node.key).sort().join()}`;
  const [snapshot, setSnapshot] = useState<{ signature: string; values: Values }>({ signature: "", values: new Map() });
  let values = snapshot.values;
  if (snapshot.signature !== signature) {
    values = new Map(all.map((node) => [node.key, { cpu: node.cpu ?? 0, memory: node.memory }]));
    setSnapshot({ signature, values });
  }
  return <T extends Sortable>(list: T[]): T[] =>
    [...list].sort((a, b) => (sort === "name" ? 0 : (values.get(b.key)?.[sort] ?? 0) - (values.get(a.key)?.[sort] ?? 0)) || a.label.localeCompare(b.label));
}

function SortHeader({ sort, onSort }: { sort: SortKey; onSort: (key: SortKey) => void }) {
  const cell = (key: SortKey, text: string, className: string) => (
    <UnstyledButton
      type="button"
      aria-label={`Sort by ${key === "cpu" ? "CPU" : key}`}
      aria-pressed={sort === key}
      onClick={() => onSort(key)}
      className={cn("flex items-center gap-1 py-1 hover:text-foreground", sort === key && "text-foreground", className)}
    >
      {text}
      {sort === key ? <ArrowDown aria-hidden="true" className="icon-sm" /> : null}
    </UnstyledButton>
  );
  return (
    <div className="sticky top-0 z-(--z-raised) flex gap-2 bg-pop px-2 text-caption text-muted-foreground">
      {cell("name", "Name", "min-w-0 flex-1 pl-5")}
      {cell("cpu", "CPU", "w-11 justify-end")}
      {cell("memory", "Memory", "w-16 justify-end")}
    </div>
  );
}

/** Satu baris: nama (dan anak panah lipat), CPU, memori, serta Stop (ikon saja) yang menggantikan angka CPU, sehingga nama dan memori tidak tertutup. */
function Row({ depth = 0, lead, cpu, memory, stop, children }: { depth?: number; lead?: ReactNode; cpu: number | null | ""; memory: number; stop?: { name: string; onClick: () => void }; children: ReactNode }) {
  return (
    <div className="group/row relative flex min-h-8 items-center gap-2 rounded-item px-2 hover:bg-surface" style={{ paddingLeft: 8 + depth * 12 }}>
      <span className="flex w-3 shrink-0 justify-center">{lead}</span>
      <div className="min-w-0 flex-1">{children}</div>
      <span className={cn("w-11 shrink-0 text-right text-footnote text-muted-foreground tabular-nums", stop && "group-focus-within/row:invisible group-hover/row:invisible max-md:invisible")}>
        {cpu === "" ? null : formatCpu(cpu)}
      </span>
      <span className="w-16 shrink-0 text-right text-footnote tabular-nums">{formatMemory(memory)}</span>
      {stop ? (
        <IconButton
          variant="secondary"
          size={24}
          label={`Stop ${stop.name}`}
          title="Stop"
          onClick={stop.onClick}
          className="absolute right-20 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 max-md:opacity-100"
        >
          <Square aria-hidden="true" className="size-2.5! fill-current" />
        </IconButton>
      ) : null}
    </div>
  );
}

function Name({ name, icon, note, strong }: { name: string; icon?: ReactNode; note?: string; strong?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {icon ? (
        <span aria-hidden="true" className="flex shrink-0 text-muted-foreground">
          {icon}
        </span>
      ) : null}
      <span className="min-w-0">
        <span title={name} className={cn("block truncate text-footnote", strong && "font-semibold")}>{name}</span>
        {note ? <span className="block truncate text-caption text-muted-foreground">{note}</span> : null}
      </span>
    </span>
  );
}

/** Logo produk bila dikenal (kontrak UI aturan 6); selain itu ikon netral. */
function productIcon(name: string, fallback: ReactNode) {
  const lower = name.toLowerCase();
  const key = [lower, lower.replace(/ /g, "-"), lower.replace(/ /g, "")].find(hasBrandLogo) ?? lower;
  return <BrandLogo name={key} size="sm" fallback={fallback} />;
}

const rowIcon = (row: ResourceRow) =>
  productIcon(row.name, row.kind === "terminal" ? <Terminal className="icon-sm" /> : row.group === "browser" ? <Globe className="icon-sm" /> : row.kind === "window" ? <AppWindow className="icon-sm" /> : <Cog className="icon-sm" />);

const BAR_COLORS: Record<ResourceGroup, string> = { works: "bg-chart-1", agents: "bg-chart-3", terms: "bg-muted-foreground", browser: "bg-chart-4", models: "bg-chart-5" };

function Meter({ total, parts, legendExtra }: { total: number; parts: { label: string; value: number; color: string }[]; legendExtra?: { label: string; value: number; color: string } }) {
  return (
    <>
      <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-surface-2">
        {parts.map((part) => (
          <span key={part.label} className={part.color} style={{ width: `${total ? (part.value / total) * 100 : 0}%` }} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-caption">
        {[...parts, ...(legendExtra ? [legendExtra] : [])].map((part) => (
          <span key={part.label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-xs", part.color)} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{part.label}</span>
            <span className="tabular-nums">{formatMemory(part.value)}</span>
          </span>
        ))}
      </div>
    </>
  );
}

function Warning({ critical, children }: { critical: boolean; children: ReactNode }) {
  return (
    <div role="status" className={cn("flex items-start gap-2 text-footnote", critical ? "text-destructive-text" : "text-status-warning-text")}>
      <TriangleAlert aria-hidden="true" className="mt-0.5 icon-sm shrink-0" />
      <span>{children}</span>
    </div>
  );
}

const Empty = ({ title, children, role }: { title: string; children: ReactNode; role?: "alert" }) => (
  <div role={role} className="flex flex-col items-center gap-1 px-4 py-6 text-center text-footnote text-muted-foreground">
    <strong className="text-foreground">{title}</strong>
    {children}
  </div>
);

/** Tab ruang kerja milik baris terminal (lewat id PTY) atau tab browser, beserta Team-nya. */
function useWorkspaceTargets() {
  const { teams } = useBotTeams();
  const tabs = new Map<string, { teamId: string; title: string }>();
  for (const [teamId, list] of collectLiveTabsByTeam()) {
    for (const tab of list) tabs.set(tab.id, { teamId, title: tab.customTitle || tab.title });
  }
  return (row: ResourceRow) => {
    const tabId = row.kind === "terminal" ? row.target && terminalTabByPty(row.target) : row.kind === "tab" ? row.target : null;
    const tab = tabId ? tabs.get(tabId) : undefined;
    if (!tabId || !tab) return null;
    const team = teams.find((item) => item.id === tab.teamId);
    return { tabId, teamId: tab.teamId, title: tab.title, team: team ? { id: team.id, name: team.name } : null };
  };
}

function WorksView({ data, refresh, onNavigate }: { data: WorksData; refresh: () => unknown; onNavigate?: () => void }) {
  const navigate = useNavigate();
  const targetOf = useWorkspaceTargets();
  const [sort, setSort] = useState<SortKey>("memory");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const busy = useRef(new Set<string>());

  const rows = data.rows.map((row) => ({ ...row, name: targetOf(row)?.title || row.name }));
  const used = rows.filter((row) => !row.unused);
  const unused = rows.filter((row) => row.unused);
  const tree = buildTree(used, (row) => (row.kind === "terminal" ? (targetOf(row)?.team ?? null) : null));
  const sorted = useStableSort(tree, sort);
  const idle = !rows.some((row) => row.group === "agents" || row.group === "terms" || row.group === "browser" || row.group === "models");

  const askStop = (row: ResourceRow) =>
    confirmAction(`It is still working${row.chat ? ` in “${row.chat.title}”` : ""}. Work it has not saved is lost.${row.chat ? " The chat itself stays." : ""}`, {
      title: `Stop ${row.name}?`,
      confirmLabel: "Stop",
      destructive: true,
    });

  const stop = async (row: ResourceRow, confirmed = row.confirm): Promise<void> => {
    if (confirmed && !(await askStop(row))) return;
    if (busy.current.has(row.id)) return;
    busy.current.add(row.id);
    try {
      await stopResource(row.id, confirmed);
    } catch (cause) {
      busy.current.delete(row.id);
      if (!confirmed && cause instanceof ApiError && cause.code === "confirmation_required") return stop(row, true);
      notify.error(cause instanceof ApiError ? cause.message : `Could not stop ${row.name}`, { cause });
    }
    await refresh();
    busy.current.delete(row.id);
  };

  const stopAll = async () => {
    const names = new Intl.ListFormat("en").format(unused.map((row) => row.name));
    const count = unused.length === 1 ? "1 unused process" : `${unused.length} unused processes`;
    if (!(await confirmAction(`${names}. Work they have not saved is lost.`, { title: `Stop ${count}?`, confirmLabel: "Stop all", destructive: true }))) return;
    try {
      const result = await stopUnusedResources(unused.map((row) => row.id));
      if (result.failed) notify.error(`Could not stop ${result.failed} of ${result.stopped + result.failed} processes`);
    } catch (cause) {
      notify.error(cause instanceof ApiError ? cause.message : "Could not stop the unused processes", { cause });
    }
    await refresh();
  };

  const open = (target: { tabId: string; teamId: string }) => {
    switchTeam(target.teamId);
    const groupId = findGroupIdForTab(getTeamLayout(target.teamId), target.tabId);
    if (groupId) activateWorkspaceTab(groupId, target.tabId);
    void navigate({ to: "/chat" });
    onNavigate?.();
  };

  const stopOf = (row: ResourceRow) => (row.stoppable ? { name: row.name, onClick: () => void stop(row) } : undefined);

  const leaf = (row: ResourceRow, note?: string) => {
    const target = targetOf(row);
    const name = <Name name={row.name} icon={rowIcon(row)} note={note ?? (row.group === "models" ? "Runs on its own" : undefined)} />;
    return target ? (
      <UnstyledButton type="button" onClick={() => open(target)} className="block w-full text-left hover:underline">
        {name}
      </UnstyledButton>
    ) : (
      name
    );
  };

  const render = (node: TreeNode, depth: number): ReactNode => {
    if (!node.children) {
      return (
        <li key={node.key}>
          <Row depth={depth} cpu={node.cpu} memory={node.memory} stop={stopOf(node.row!)}>
            {leaf(node.row!)}
          </Row>
        </li>
      );
    }
    const expanded = !closed.has(node.key);
    const toggle = () =>
      setClosed((current) => {
        const next = new Set(current);
        if (!next.delete(node.key)) next.add(node.key);
        return next;
      });
    const Chevron = expanded ? ChevronDown : ChevronRight;
    return (
      <li key={node.key}>
        <Row depth={depth} cpu={node.cpu} memory={node.memory} lead={<Chevron aria-hidden="true" className="icon-sm text-muted-foreground" />}>
          <UnstyledButton type="button" aria-expanded={expanded} onClick={toggle} className="block w-full text-left">
            <Name name={node.label} strong={depth === 0} />
          </UnstyledButton>
        </Row>
        {expanded ? <ul>{sorted(node.children as TreeNode[]).map((child) => render(child, depth + 1))}</ul> : null}
      </li>
    );
  };

  const groups = (Object.keys(GROUP_LABELS) as ResourceGroup[])
    .map((group) => ({ label: GROUP_LABELS[group], color: BAR_COLORS[group], value: rows.filter((row) => row.group === group).reduce((sum, row) => sum + row.memory, 0) }))
    .filter((part) => part.value > 0);
  const tone = memoryTone(data);
  const reservedText = `Works has reserved ${formatMemory(data.committed_memory)} of ${formatMemory(data.total_memory)}`;

  return (
    <>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <div className="flex items-baseline justify-between gap-2 text-footnote">
          <strong>Memory</strong>
          <span>
            <strong className="tabular-nums">{formatMemory(data.memory)}</strong> <span className="text-muted-foreground">used by Works, of {formatMemory(data.total_memory)}</span>
          </span>
        </div>
        <Meter total={data.total_memory} parts={groups} />
        {tone === "full" ? (
          <Warning critical>{`Memory is almost full. ${reservedText}, so this PC may slow down. Stop something you do not need.`}</Warning>
        ) : tone === "high" ? (
          <Warning critical={false}>{`${reservedText}.`}</Warning>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t-[0.5px] border-hairline-strong px-1 pb-1">
        <SortHeader sort={sort} onSort={setSort} />
        {idle ? <Empty title="No agents or terminals are running">They appear here when they start.</Empty> : null}
        <ul>{sorted(tree).map((node) => render(node, 0))}</ul>
        {unused.length ? (
          <div className="mt-1 border-t-[0.5px] border-hairline-strong pt-2">
            <div className="flex items-center justify-between gap-2 px-2 pb-1">
              <div className="min-w-0">
                <h3 className="text-footnote font-semibold">Not in use</h3>
                <p className="text-caption text-muted-foreground">Still running, but nothing uses them</p>
              </div>
              <Button variant="secondary" size={24} onClick={() => void stopAll()}>
                Stop all {unused.length}
              </Button>
            </div>
            <ul>
              {unused.map((row) => (
                <li key={row.id}>
                  <Row cpu={row.cpu} memory={row.memory} stop={stopOf(row)}>
                    {leaf(row, row.chat ? "Its chat was deleted" : undefined)}
                  </Row>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </>
  );
}

function PcView({ data, onShowWorks }: { data: PcData; onShowWorks: () => void }) {
  const [sort, setSort] = useState<SortKey>("memory");
  const [showSmall, setShowSmall] = useState(false);
  const items = data.rows.map((row) => ({ ...row, key: row.id, label: row.name }));
  const sorted = useStableSort(items, sort);
  const isSmall = (row: PcRow) => row.section !== "works" && row.memory < SMALL_PROGRAM;
  const small = data.rows.filter(isSmall).length;
  const critical = data.percent >= 90;

  const program = (row: PcRow) => {
    if (row.section === "works") {
      return (
        <Row cpu={row.cpu} memory={row.memory} lead={<ChevronRight aria-hidden="true" className="icon-sm text-muted-foreground" />}>
          <UnstyledButton type="button" aria-label="Works, show details" onClick={onShowWorks} className="block w-full text-left">
            <Name name={row.name} note="and what it runs" />
          </UnstyledButton>
        </Row>
      );
    }
    const other = row.name === "Other Windows memory";
    return (
      <Row cpu={other ? "" : row.cpu} memory={row.memory}>
        <Name
          name={row.name}
          icon={other ? undefined : productIcon(row.name, <AppWindow className="icon-sm" />)}
          note={other ? "Shared, cached, and system" : row.processes > 1 ? `${row.processes} processes` : undefined}
        />
      </Row>
    );
  };

  const section = (title: string, list: typeof items) =>
    list.length ? (
      <>
        <h3 className="px-2 pt-2 pb-1 text-caption font-semibold text-muted-foreground">{title}</h3>
        <ul>
          {sorted(list.filter((row) => showSmall || !isSmall(row))).map((row) => (
            <li key={row.id}>{program(row)}</li>
          ))}
        </ul>
      </>
    ) : null;

  return (
    <>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <div className="flex items-baseline justify-between gap-2 text-footnote">
          <strong>Memory</strong>
          <span>
            <strong className="tabular-nums">{formatMemory(data.used)}</strong> <span className="text-muted-foreground">in use, of {formatMemory(data.total)}</span>{" "}
            <strong className={cn("tabular-nums", critical ? "text-destructive-text" : data.percent >= 80 && "text-status-warning-text")}>{Math.round(data.percent)}%</strong>
          </span>
        </div>
        <Meter
          total={data.total}
          parts={[
            { label: "Works", value: data.works, color: "bg-chart-1" },
            { label: "Other apps", value: data.other_apps, color: "bg-chart-4" },
            { label: "Windows", value: data.windows, color: "bg-chart-3" },
          ]}
          legendExtra={{ label: "Available", value: data.available, color: "bg-surface-2" }}
        />
        {critical ? <Warning critical>Memory on this PC is almost full.</Warning> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t-[0.5px] border-hairline-strong px-1 pb-1">
        <SortHeader sort={sort} onSort={setSort} />
        {section("Apps", items.filter((row) => row.section !== "windows"))}
        {section("Windows", items.filter((row) => row.section === "windows"))}
        {small ? (
          <Button variant="plain" size={24} aria-expanded={showSmall} onClick={() => setShowSmall(!showSmall)}>
            {showSmall ? "Show less" : `Show ${small} smaller program${small === 1 ? "" : "s"}`}
          </Button>
        ) : null}
        <p className="px-2 py-2 text-caption text-muted-foreground">To close other programs, use Task Manager. Works can only stop what it started.</p>
      </div>
    </>
  );
}

/** Sakelar Works / This PC sesuai mockup (RM-11, pengecualian N-3): logo Works (huruf W) di kiri, desktop di kanan, penggeser di bawah yang aktif. */
function ViewSwitch({ pc, onChange }: { pc: boolean; onChange: (view: ResourceView) => void }) {
  return (
    <UnstyledButton
      type="button"
      role="switch"
      aria-checked={pc}
      aria-label="Show this PC"
      title={pc ? "Showing this PC" : "Showing Works"}
      onClick={() => onChange(pc ? "works" : "pc")}
      className="relative grid h-7.5 w-15.5 shrink-0 cursor-pointer grid-cols-2 place-items-center rounded-full border border-muted-foreground bg-shell px-0.5 text-muted-foreground"
    >
      <span aria-hidden="true" className={cn("absolute top-0.5 left-0.5 h-6 w-7 rounded-full bg-primary transition-transform duration-(--duration-fast) ease-(--ease-standard)", pc && "translate-x-7")} />
      <span aria-hidden="true" className={cn("relative text-control font-semibold", !pc && "text-primary-foreground")}>W</span>
      <Monitor aria-hidden="true" className={cn("relative icon-sm", pc && "text-primary-foreground")} />
    </UnstyledButton>
  );
}

/** 36.10c: isi panel resource manager. Hanya dipasang saat panel terbuka; query berhenti saat panel dilepas. */
export function ResourcePanel({ onClose, onNavigate }: { onClose: () => void; onNavigate?: () => void }) {
  const [view, setView] = useState<ResourceView>(loadResourceView);
  const query = useQuery({ queryKey: ["resources", view], queryFn: () => readResources(view), refetchInterval: POLL_MS, retry: false, gcTime: 0 });
  const data = query.data;
  // Saat dibaca ulang tanpa data, TanStack kembali ke "pending": kegagalan diingat lewat hitungannya supaya pesan tidak berkedip.
  const failed = query.isError || (!data && query.errorUpdateCount > 0);
  const changeView = (next: ResourceView) => {
    saveResourceView(next);
    setView(next);
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2 px-3 py-2">
        <h2 className="min-w-0 flex-1 truncate text-body font-semibold">
          Resources<span className="ml-1.5 text-caption font-normal text-muted-foreground">{view === "pc" ? "This PC" : "Works"}</span>{data?.view === "pc" && data.cpu !== null ? <span className="ml-1.5 text-caption font-normal text-muted-foreground">CPU {Math.round(data.cpu)}%</span> : null}
        </h2>
        <ViewSwitch pc={view === "pc"} onChange={changeView} />
        <IconButton label="Refresh" title="Refresh" size={28} onClick={() => void query.refetch()}>
          <RefreshCw aria-hidden="true" />
        </IconButton>
        <IconButton label="Close" title="Close" size={28} onClick={onClose}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      {failed ? (
        <Empty role="alert" title="Could not read running processes">
          Nothing was stopped.
          <Button variant="secondary" size={24} className="mt-2" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </Empty>
      ) : !data ? (
        <p aria-busy="true" className="px-3 py-6 text-center text-footnote text-muted-foreground">
          Reading running processes…
        </p>
      ) : data.view === "works" ? (
        <WorksView data={data} refresh={() => query.refetch()} onNavigate={onNavigate} />
      ) : (
        <PcView data={data} onShowWorks={() => changeView("works")} />
      )}
    </div>
  );
}
