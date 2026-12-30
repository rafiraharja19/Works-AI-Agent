import { useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRight, Ellipsis, Lock, RotateCcw } from "lucide-react";
import { SidebarPreview } from "@/components/app-sidebar";
import { IconButton } from "@/components/icon-button";
import { PaneCard, PaneHeading, Row } from "@/components/kit";
import { PANE_SELECT, PaneSwitch } from "@/components/settings/pane-form";
import { TeamSizePage } from "@/components/settings/team-size-page";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ReorderList } from "@/components/ui/reorder-list";
import { Select } from "@/components/ui/select";
import { UnstyledButton } from "@/components/ui/unstyled";
import { setSidebarWidth, SIDEBAR_WIDTH_DEFAULT, SIDEBAR_WIDTH_MAX, SIDEBAR_WIDTH_MIN, useAppShell, useSidebarWidth, type SidebarMode } from "@/lib/app-shell";
import { CONVERSATION_LIST_LIMIT } from "@/lib/conversations";
import { notify } from "@/lib/notify";
import { hiddenMessage, parseSidebarLayout, readSidebarLayout, saveSidebarLayout, SIDEBAR_ITEMS, useSidebarLayout, type SidebarItemId, type SidebarLayout, type SidebarVisibility } from "@/lib/sidebar-layout";
import { teamSizePreset } from "@/lib/team-size";
import { cn } from "@/lib/utils";

/** Settings › Sidebar (36.11b dan 36.11c, mockup `docs/design/mockup-sidebar-kustom.html`). */

type State = { layout: SidebarLayout; width: number; mode: SidebarMode };

/** Bentuk baku lewat parser, supaya dua susunan yang sama menghasilkan teks yang sama. */
const layoutOf = (saved: object) => parseSidebarLayout(JSON.stringify({ version: 1, ...saved }));
const fingerprint = ({ layout, width, mode }: State) => JSON.stringify([layoutOf(layout), width, mode]);
const preset = (layout: object = {}, width = SIDEBAR_WIDTH_DEFAULT): State => ({ layout: layoutOf(layout), width, mode: "expanded" });

const PRESETS = [
  { id: "default", name: "Default", text: "Everything, in the usual order", state: preset() },
  { id: "focus", name: "Chat focus", text: "New chat, Search, and your chats", state: preset({ vis: { inbox: "count", memory: "hide", skills: "hide", tasks: "hide", teams: "hide" } }) },
  { id: "teams", name: "Teams first", text: "Teams at the top, pages below", state: preset({ order: ["new", "teams", "search", "inbox", "tasks", "memory", "skills", "recents"], vis: { memory: "count", skills: "count" }, teamSort: "needs" }) },
  { id: "compact", name: "Compact", text: "Narrow, with shorter rows", state: preset({ row: 28, size: { sub: "none" } }, 200) },
];

/** `live` dengan kunci yang berbeda antara `before` dan `after` dikembalikan ke `before`. */
function restoreChanged<T extends object>(live: T, before: T, after: T): T {
  const next = { ...live };
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) next[key] = before[key];
  }
  return next;
}

const VIS_LABEL: Record<"show" | SidebarVisibility, string> = { show: "Show", count: "Only when waiting", hide: "Hide" };
const NOTES: Partial<Record<SidebarItemId, string>> = { new: "Always shown", inbox: "Permission requests always bring it back", teams: "Section", recents: "Section" };
const item = (id: SidebarItemId) => SIDEBAR_ITEMS.find((entry) => entry.id === id)!;

export function SidebarSettingsSection() {
  const { page } = useSearch({ strict: false }) as { page?: string };
  return page === "size" ? <TeamSizePage /> : <SidebarPane />;
}

function SidebarPane() {
  const navigate = useNavigate();
  const layout = useSidebarLayout();
  const [width] = useSidebarWidth();
  const { mode, setMode } = useAppShell();
  const [announce, setAnnounce] = useState("");
  const current: State = { layout, width, mode };
  const isDefault = fingerprint(current) === fingerprint(PRESETS[0]!.state);

  const apply = (next: State) => {
    saveSidebarLayout(next.layout);
    setSidebarWidth(next.width);
    setMode(next.mode);
  };
  /** Hanya yang diubah aksi itu yang kembali; perubahan sesudahnya, juga dari jendela lain, tetap (audit 36.11d, F3). */
  const undo = (before: State, after: State) => {
    const now = readSidebarLayout();
    saveSidebarLayout({ ...restoreChanged(now, before.layout, after.layout), vis: restoreChanged(now.vis, before.layout.vis, after.layout.vis) });
    if (before.width !== after.width) setSidebarWidth(before.width);
    if (before.mode !== after.mode) setMode(before.mode);
  };
  /** SB-11: titik awal, Reset, dan menyembunyikan bisa diurungkan. */
  const applyWithUndo = (next: State, message: string) => {
    apply(next);
    notify.undo(message, { label: "Undo", onClick: () => undo(current, next) });
  };
  const change = (patch: Partial<SidebarLayout>) => saveSidebarLayout(layoutOf({ ...layout, ...patch }));

  const setVisibility = (id: SidebarItemId, choice: string) => {
    const next = { ...current, layout: layoutOf({ ...layout, vis: { ...layout.vis, [id]: choice } }) };
    if (choice === "show") apply(next);
    else applyWithUndo(next, hiddenMessage(id, choice as SidebarVisibility));
  };

  const move = (id: SidebarItemId, step: 1 | -1) => {
    const order = layout.order.filter((entry) => entry !== id);
    const to = layout.order.indexOf(id) + step;
    order.splice(to, 0, id);
    change({ order });
    setAnnounce(`${item(id).label} is now number ${to + 1} of ${order.length}.`);
  };

  return (
    <div className="@container">
      <div className="flex flex-col gap-6 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-start @3xl:gap-7">
        <div className="order-2 flex min-w-0 flex-col @3xl:order-1">
          <PaneHeading note="Pick one, then change anything below.">Start from</PaneHeading>
          <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-4">
            {PRESETS.map((entry) => (
              <UnstyledButton
                key={entry.id}
                type="button"
                aria-pressed={fingerprint(current) === fingerprint(entry.state)}
                onClick={() => applyWithUndo(entry.state, `${entry.name} applied`)}
                className="flex cursor-pointer flex-col items-start gap-0.5 rounded-xl border border-border bg-grouped-card px-3 py-2.5 text-left hover:bg-shell-hover aria-pressed:border-accent"
              >
                <span className="text-callout font-medium text-foreground">{entry.name}</span>
                <span className="text-footnote text-muted-foreground">{entry.text}</span>
              </UnstyledButton>
            ))}
          </div>

          <div className="flex flex-col pt-10">
            <PaneCard title="Items" note="Drag to change the order. Hidden pages stay in the “More” button at the bottom of the sidebar.">
              <ReorderList
                inset
                label="Sidebar items"
                items={layout.order}
                getId={(id) => id}
                getLabel={(id) => item(id).label}
                onReorder={(order) => saveSidebarLayout(layoutOf({ ...layout, order }))}
                renderItem={(id, index) => {
                  const entry = item(id);
                  const allowed: readonly SidebarVisibility[] = entry.allowed;
                  return (
                    <>
                      <entry.icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <label className={cn("truncate font-medium", layout.vis[id] ? "text-muted-foreground" : "text-foreground")}>{entry.label}</label>
                        {NOTES[id] ? <span className="text-footnote text-muted-foreground">{NOTES[id]}</span> : null}
                      </span>
                      {allowed.length === 0 ? (
                        <Lock aria-hidden="true" className="icon-sm shrink-0 text-muted-foreground" />
                      ) : (
                        <Select
                          aria-label={`${entry.label} visibility`}
                          className={cn(PANE_SELECT, "w-44 shrink-0")}
                          value={layout.vis[id] ?? "show"}
                          onValueChange={(choice) => setVisibility(id, choice)}
                          options={(["show", ...allowed] as const).map((value) => ({ value, label: VIS_LABEL[value] }))}
                        />
                      )}
                      {/* Alternatif tanpa menyeret. */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <IconButton label={`Move ${entry.label}`} size={28}>
                            <Ellipsis aria-hidden="true" />
                          </IconButton>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem disabled={index === 0} onSelect={() => move(id, -1)}>Move up</DropdownMenuItem>
                          <DropdownMenuItem disabled={index === layout.order.length - 1} onSelect={() => move(id, 1)}>Move down</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  );
                }}
              />
            </PaneCard>
            <span role="status" className="sr-only">{announce}</span>
          </div>

          <div className="flex flex-col pt-10">
            <PaneCard title="Size">
              <Row label="Sidebar">
                <Select
                  aria-label="Sidebar"
                  className={PANE_SELECT}
                  value={mode}
                  onValueChange={(value) => setMode(value as SidebarMode)}
                  options={[{ value: "expanded", label: "Full" }, { value: "rail", label: "Icons only" }, { value: "hidden", label: "Hidden" }]}
                />
              </Row>
              <Row label="Width" description="You can also drag its edge">
                <input
                  type="range"
                  aria-label="Width"
                  min={SIDEBAR_WIDTH_MIN}
                  max={SIDEBAR_WIDTH_MAX}
                  step={5}
                  value={width}
                  disabled={mode !== "expanded"}
                  onChange={(event) => setSidebarWidth(Number(event.target.value))}
                  className="w-40 accent-primary disabled:opacity-50"
                />
                <output className="w-14 text-right text-footnote tabular-nums text-muted-foreground">{width} px</output>
              </Row>
              <Row label="Row height">
                <Select
                  aria-label="Row height"
                  className={PANE_SELECT}
                  value={String(layout.row ?? 34)}
                  onValueChange={(value) => change({ row: Number(value) as SidebarLayout["row"] })}
                  options={[{ value: "28", label: "Small" }, { value: "34", label: "Medium" }, { value: "40", label: "Large" }]}
                />
              </Row>
              <PaneSwitch label="Works logo" description="Without it, the first item moves to the top" checked={layout.logo !== false} onCheckedChange={(on) => change({ logo: on ? undefined : false })} />
              <PaneSwitch label="Show counts" description="Numbers on Inbox, Memory, and Skills & tools" checked={layout.counts !== false} onCheckedChange={(on) => change({ counts: on ? undefined : false })} />
            </PaneCard>
          </div>

          <div className="flex flex-col pt-10">
            <PaneCard title="Teams">
              <Row label="Team and bot size" description={`${teamSizePreset(layout.size) ?? "Custom"} · rows, photos, spacing, text`} onClick={() => void navigate({ to: "/settings", search: { section: "sidebar", page: "size" } })}>
                <ChevronRight aria-hidden="true" className="icon-sm text-muted-foreground" />
              </Row>
              <Row label="Sort by">
                <Select
                  aria-label="Sort teams by"
                  className={PANE_SELECT}
                  value={layout.teamSort ?? "manual"}
                  onValueChange={(value) => change({ teamSort: value as SidebarLayout["teamSort"] })}
                  options={[{ value: "manual", label: "My order" }, { value: "needs", label: "Needs you first" }, { value: "recent", label: "Latest activity" }, { value: "name", label: "Name" }]}
                />
              </Row>
              <PaneSwitch label="Hide quiet teams" description="Nothing running, unread, or waiting" checked={layout.teamHideQuiet === true} onCheckedChange={(on) => change({ teamHideQuiet: on ? true : undefined })} />
            </PaneCard>
          </div>

          <div className="flex flex-col pt-10">
            <PaneCard title="Recents">
              <Row label="Group by">
                <Select
                  aria-label="Group chats by"
                  className={PANE_SELECT}
                  value={layout.chatGroup ?? "date"}
                  onValueChange={(value) => change({ chatGroup: value as SidebarLayout["chatGroup"] })}
                  options={[{ value: "date", label: "Date" }, { value: "none", label: "No groups" }]}
                />
              </Row>
              <Row label="Show" description="Older chats stay in Search">
                <Select
                  aria-label="Number of chats"
                  className={PANE_SELECT}
                  value={String(layout.chatLimit ?? "all")}
                  onValueChange={(value) => change({ chatLimit: Number(value) as SidebarLayout["chatLimit"] })}
                  options={[{ value: "all", label: `Latest ${CONVERSATION_LIST_LIMIT}` }, { value: "5", label: "Latest 5" }, { value: "20", label: "Latest 20" }]}
                />
              </Row>
              <PaneSwitch label="Starred at the top" checked={layout.starred !== false} onCheckedChange={(on) => change({ starred: on ? undefined : false })} />
              <PaneSwitch label="Channel filter" description="Works, Telegram, WhatsApp, and Email" checked={layout.channelFilter !== false} onCheckedChange={(on) => change({ channelFilter: on ? undefined : false })} />
            </PaneCard>
          </div>

          <div className="flex flex-col pt-10">
            <PaneCard title="Reset">
              <Row label="Reset the sidebar" description="Your chats and teams are not changed">
                <Button variant="secondary" size={24} disabled={isDefault} onClick={() => applyWithUndo(PRESETS[0]!.state, "Sidebar reset")}>
                  <RotateCcw aria-hidden="true" className="icon-sm" />
                  Reset
                </Button>
              </Row>
            </PaneCard>
          </div>
        </div>

        <div className="order-1 flex flex-col gap-1.5 @3xl:sticky @3xl:top-0 @3xl:order-2">
          <div className="flex justify-between gap-4 text-footnote text-muted-foreground">
            <span>Preview</span>
            <span>{mode === "expanded" ? `${width} px` : mode === "rail" ? "Icons only" : "Hidden"}</span>
          </div>
          {mode === "hidden" ? (
            <div className="grid h-95 w-48 place-items-center rounded-card border border-dashed border-border p-4 text-center text-footnote text-muted-foreground @3xl:h-147.5">The sidebar is hidden. Press Ctrl+B to bring it back.</div>
          ) : (
            <SidebarPreview layout={layout} rail={mode === "rail"} width={width} />
          )}
        </div>
      </div>
    </div>
  );
}
