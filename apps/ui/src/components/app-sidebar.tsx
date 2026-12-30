import { Fragment, useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, CircleDollarSign, Ellipsis, Gauge, PanelLeftClose, PanelLeftOpen, Plus, Settings, SlidersHorizontal, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { useMemorySuggestions } from "@/components/knowledge/memory-data";
import { useWaitingCount } from "@/components/knowledge/tab-counts";
import { CreateBotModal } from "@/components/bots/create-bot-modal";
import { CreateTeamModal } from "@/components/bots/create-team-modal";
import { TeamList, setSidebarTeamOpen } from "@/components/bots/team-list";
import { useSidebarArrange } from "@/components/sidebar-arrange";
import { ALERT_LABELS, ResourceButton, ResourcePopover, useMemoryAlert } from "@/components/resources/resource-button";
import { PreviewRecents, PreviewTeams } from "@/components/sidebar-preview-sections";
import { SidebarRecents } from "@/components/sidebar-recents";
import { SidebarSplitter } from "@/components/sidebar-split";
import { RECENTS_MIN, splitStyle, teamsMin } from "@/lib/sidebar-split";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PopoverAnchor } from "@/components/ui/popover";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  clampSidebarWidth,
  setSidebarWidth,
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  useAppShell,
  useSidebarWidth,
  type SidebarMode,
} from "@/lib/app-shell";
import { startNewConversation } from "@/lib/chat-store";
import { useCrossTeamSignals } from "@/lib/cross-team-signals";
import { useInboxCount } from "@/lib/inbox-api";
import { notify } from "@/lib/notify";
import { isSidebarItemShown, restoreSidebarItem, showSidebarItem, SIDEBAR_ITEMS, useSidebarLayout, type SidebarItemId, type SidebarLayout } from "@/lib/sidebar-layout";
import { openNewChatWorkspaceTab } from "@/lib/workspace";
import { cn } from "@/lib/utils";

/**
 * Sidebar navigasi aplikasi (docs/design/works-design.md §7, Lampiran A A3.1): Chat, Inbox, Memory, Skills & tools (ketiganya dengan angka), Tasks; Settings di
 * bawah. Di layar ≥ 900 px menempel di kiri; di layar sempit tampil sebagai overlay modal yang dibuka dari bilah atas.
 * Urutan dan item yang disembunyikan datang dari `lib/sidebar-layout.ts` (36.11a).
 */
type AppSidebarProps = {
  /** Jumlah permintaan yang menunggu di Inbox. */
  pending: number;
  /** Settings tidak ditampilkan di browser jarak jauh. */
  showSettings: boolean;
  /** Dilipat pengguna: sidebar menempel disembunyikan (layar lebar). */
  collapsed?: boolean;
  /** `rail`: hanya ikon (layar lebar). Bawaan `expanded`. */
  mode?: SidebarMode;
  overlayOpen: boolean;
  onOverlayClose: () => void;
};

const SIDEBAR_SECTIONS_KEY = "works.sidebarSections";
const WIDTH_KEY_STEP = 16;

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
  }
}

type SectionId = "teams" | "recents";
const SECTION_DEFAULTS: Record<SectionId, boolean> = { teams: true, recents: true };

function readSections(): Record<SectionId, boolean> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(SIDEBAR_SECTIONS_KEY) ?? "{}");
    const obj = (typeof parsed === "object" && parsed !== null ? parsed : {}) as Record<string, unknown>;
    return {
      teams:
        typeof obj.teams === "boolean"
          ? obj.teams
          : typeof obj.bots === "boolean"
            ? obj.bots
            : SECTION_DEFAULTS.teams,
      recents: typeof obj.recents === "boolean" ? obj.recents : SECTION_DEFAULTS.recents,
    };
  } catch {
    return { ...SECTION_DEFAULTS };
  }
}

function useSidebarSections() {
  const [open, setOpen] = useState(readSections);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIDEBAR_SECTIONS_KEY) setOpen(readSections());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const toggle = useCallback((id: SectionId) => {
    setOpen((current) => {
      const next = { ...current, [id]: !current[id] };
      writeStorage(SIDEBAR_SECTIONS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [open, toggle] as const;
}

/** Judul accordion (mockup 14b `.grp`: chevron + judul, `aria-expanded`); isi hanya dirender saat terbuka. */
function SidebarSection({ id, title, open, onToggle, grow = false, style, action, children }: { id: SectionId; title: string; open: boolean; onToggle: (id: SectionId) => void; grow?: boolean; style?: React.CSSProperties; action?: React.ReactNode; children: React.ReactNode }) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section data-sidebar-section={id} style={style} className={cn("flex flex-col", !open ? "shrink-0" : grow ? "h-[max(min(240px,70%),calc(100%-458px))] flex-1" : "min-h-0")}>
      <div data-sidebar-item={id} draggable className="flex items-center gap-1 pr-1 pt-2.5 pb-1">
        <UnstyledButton
          type="button"
          aria-expanded={open}
          aria-controls={`sidebar-section-${id}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-control px-2.5 py-0.5 text-left text-footnote text-muted-foreground hover:text-foreground"
          onClick={() => onToggle(id)}
        >
          <Chevron className="icon-sm shrink-0" aria-hidden="true" />
          <span className="truncate">{title}</span>
        </UnstyledButton>
        {action}
      </div>
      {open ? (
        <div id={`sidebar-section-${id}`} className={cn("flex min-h-0 flex-col", grow && "flex-1")}>
          {children}
        </div>
      ) : null}
    </section>
  );
}

/** Baris nav (mockup `.row`): 34 px, radius kontrol 8, jarak 10, ikon 18. Aktif tidak tebal. */
const navRowBase = "flex min-h-[34px] w-full items-center gap-2.5 rounded-control px-2.5 py-0.5 text-body transition-colors";
const rowClass = cn(
  navRowBase,
  "text-foreground hover:bg-shell-hover",
  "[&.active]:bg-shell-selected [&.active]:text-foreground [&_svg]:size-[18px] [&_svg]:text-muted-foreground [&_svg]:shrink-0",
);

/** Logo "W" (mockup 14b `#sidebar-kanal`): kotak aksen 24 px; kata "Works" menyertainya hanya saat sidebar lebar. */
function SidebarLogo({ wordmark = true }: { wordmark?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-md bg-primary text-callout font-semibold text-primary-foreground">
        W
      </span>
      {wordmark ? <span className="text-body font-semibold">Works</span> : <span className="sr-only">Works</span>}
    </span>
  );
}

/** Rail: badge teks pindah ke sudut ikon (`top:2px; right:0`, mockup `.rail .bd`). */
function CountBadge({ count, noun = "waiting", rail = false }: { count: number; noun?: string; rail?: boolean }) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={`${count} ${noun}`}
      className={cn(
        "inline-flex items-center justify-center rounded-full text-caption",
        rail
          ? "absolute right-0 top-0.5 h-4 min-w-4 bg-primary px-1 font-semibold text-primary-foreground"
          : "ml-auto min-w-[18px] bg-shell-selected [.active_&]:bg-shell px-1.5 py-px text-foreground",
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

type ItemCounts = Partial<Record<SidebarItemId, number>>;

const sidebarItem = (id: SidebarItemId) => SIDEBAR_ITEMS.find((item) => item.id === id)!;

/**
 * Tombol More: semua item yang disembunyikan, lalu Usage dan Resources (36.11, F4; bukan di web jarak jauh, `desktop` false).
 * Titik = ada yang menunggu di balik salah satunya, atau memori tinggi (warnanya menang).
 */
function SidebarMore({ hidden, counts, rail, desktop, onSelect, onUsage, onCustomize, onNavigate }: { hidden: SidebarItemId[]; counts: ItemCounts; rail: boolean; desktop: boolean; onSelect: (id: SidebarItemId) => void; onUsage: () => void; onCustomize?: () => void; onNavigate?: () => void }) {
  const { byTeam } = useCrossTeamSignals();
  const teams = [...byTeam.values()].reduce((sum, team) => sum + team.counts.approval + team.counts.question, 0);
  const countOf = (id: SidebarItemId) => (id === "teams" ? teams : (counts[id] ?? 0));
  const waiting = hidden.reduce((sum, id) => sum + countOf(id), 0);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  // Panel dibuka sesudah menu selesai menutup, supaya fokus yang dikembalikan menu tidak menutupnya lagi.
  const openResources = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tone = useMemoryAlert(desktop && !resourcesOpen);
  const memory = tone ? ALERT_LABELS[tone] : "";
  const memoryDot = tone === "full" ? "bg-destructive" : "bg-warning";
  const dot = tone ? memoryDot : waiting > 0 ? "bg-status-warning" : null;
  return (
    <ResourcePopover open={resourcesOpen} onOpenChange={setResourcesOpen} onNavigate={onNavigate} returnFocus={triggerRef}>
      <DropdownMenu>
        <PopoverAnchor asChild>
          <DropdownMenuTrigger asChild>
            <IconButton ref={triggerRef} label={`More, ${hidden.length} hidden${waiting > 0 ? `, ${waiting} waiting` : ""}${memory}`} tooltip="More" size={36} className={cn("relative", !rail && "ml-auto")}>
              <Ellipsis aria-hidden="true" />
              {dot ? <span aria-hidden="true" className={cn("absolute right-1.5 top-1.5 size-2 rounded-full", dot)} /> : null}
            </IconButton>
          </DropdownMenuTrigger>
        </PopoverAnchor>
        <DropdownMenuContent
          side={rail ? "right" : "top"}
          align="end"
          wide
          onCloseAutoFocus={(event) => {
            if (!openResources.current) return;
            openResources.current = false;
            event.preventDefault();
            setResourcesOpen(true);
          }}
        >
          {hidden.map((id) => {
            const item = sidebarItem(id);
            return (
              <DropdownMenuItem key={id} onSelect={() => onSelect(id)}>
                <item.icon aria-hidden="true" />
                <span className="flex-1">{item.label}</span>
                {"section" in item ? <span className="text-caption text-muted-foreground">show again</span> : null}
                <CountBadge count={countOf(id)} noun={"noun" in item ? item.noun : undefined} />
              </DropdownMenuItem>
            );
          })}
          {desktop ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onUsage}>
                <CircleDollarSign aria-hidden="true" />
                Usage
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => (openResources.current = true)}>
                <Gauge aria-hidden="true" />
                <span className="flex-1">Resources</span>
                {tone ? (
                  <>
                    <span className="sr-only">{memory}</span>
                    <span aria-hidden="true" className={cn("size-2 rounded-full", memoryDot)} />
                  </>
                ) : null}
              </DropdownMenuItem>
            </>
          ) : null}
          {onCustomize ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onCustomize}>
                <SlidersHorizontal aria-hidden="true" />
                Customize sidebar…
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </ResourcePopover>
  );
}

function NavContent({ pending, showSettings, onNavigate, rail = false, resizable = false, fold }: { pending: number; showSettings: boolean; onNavigate?: () => void; rail?: boolean; resizable?: boolean; fold?: React.ReactNode }) {
  const navigate = useNavigate();
  const { setSearchOpen } = useAppShell();
  const [sections, toggleSection] = useSidebarSections();
  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [createBotTeamId, setCreateBotTeamId] = useState<string | null>(null);
  const suggested = useMemorySuggestions(30_000).data?.length ?? 0;
  const waiting = useWaitingCount(30_000);
  const railClass = rail ? "items-center [&_a]:relative [&_a]:size-9 [&_a]:min-h-9 [&_button]:size-9 [&_button]:min-h-9 [&_a]:justify-center [&_button]:justify-center [&_a]:p-0 [&_button]:p-0 [&_.nav-label]:sr-only" : "";
  const layout = useSidebarLayout();
  const counts: ItemCounts = { inbox: pending, memory: suggested, skills: waiting };
  const shown = layout.order.filter((id) => isSidebarItemShown(layout, id, counts[id] ?? 0));
  const hidden = layout.order.filter((id) => !shown.includes(id));
  // Baris sebelum bagian pertama masuk `<nav>`; sisanya (bagian dan baris di antaranya) mengikuti urutan tersimpan.
  const firstSection = shown.findIndex((id) => "section" in sidebarItem(id));
  const headCount = firstSection < 0 ? shown.length : firstSection;
  const blocks: ("teams" | "recents" | SidebarItemId[])[] = [];
  for (const id of shown.slice(headCount)) {
    const last = blocks[blocks.length - 1];
    if (id === "teams" || id === "recents") blocks.push(id);
    else if (Array.isArray(last)) last.push(id);
    else blocks.push([id]);
  }

  // Bawaan (Teams di atas Recents, tanpa baris di antaranya) punya dua area gulir; susunan lain digulir sebagai satu (36.11c).
  // 38.2w: Recents minimal min(isinya, max(min(240px,70%), tinggi − 458px)); 458 = judul Teams 38 + 420 batas lama. Sisanya milik Teams.
  const single = !rail && !["", "teams", "recents", "teams,recents"].includes(blocks.join());

  // 38.2y: pembatas hanya saat Teams di atas Recents, keduanya terbuka, sebagai dua area gulir.
  const split = resizable && !rail && blocks.join() === "teams,recents" && sections.teams && sections.recents;
  const teamsShare = split ? layout.teamsShare : undefined;

  const startChat = () => {
    openNewChatWorkspaceTab();
    startNewConversation();
    void navigate({ to: "/chat" });
    onNavigate?.();
  };
  const openSearch = () => {
    setSearchOpen(true);
    onNavigate?.();
  };
  const customize = () => {
    void navigate({ to: "/settings", search: { section: "sidebar" } });
    onNavigate?.();
  };
  const openUsage = () => {
    void navigate({ to: "/settings", search: { section: "usage" } });
    onNavigate?.();
  };
  const selectHidden = (id: SidebarItemId) => {
    const item = sidebarItem(id);
    if (id === "search") openSearch();
    else if ("to" in item) {
      void navigate({ to: item.to });
      onNavigate?.();
    } else {
      const previous = layout.vis[id];
      showSidebarItem(id);
      notify.undo(`${item.label} shown again`, { label: "Undo", onClick: () => restoreSidebarItem(id, previous) });
    }
  };

  const arrange = useSidebarArrange({
    layout,
    shown: rail ? shown.filter((id) => id !== "recents") : shown,
    onCustomize: showSettings ? customize : undefined,
  });

  // Tanpa logo (36.11b, SB-6b), tombol lipat ikut item pertama.
  const foldFor = (id: SidebarItemId) => (id === shown[0] ? fold : null);
  const renderHeadRow = (id: SidebarItemId) =>
    foldFor(id) ? (
      <div key={id} className="flex items-center gap-0.5">
        <div className="min-w-0 flex-1">{renderRow(id)}</div>
        {fold}
      </div>
    ) : (
      renderRow(id)
    );

  const renderRow = (id: SidebarItemId) => {
    const item = sidebarItem(id);
    if ("to" in item) {
      return (
        <Link key={id} data-sidebar-item={id} draggable to={item.to} activeOptions={id === "skills" ? { includeSearch: false } : undefined} className={rowClass} onClick={onNavigate}>
          <item.icon aria-hidden="true" />
          <span className="nav-label">{item.label}</span>
          <CountBadge count={layout.counts === false ? 0 : (counts[id] ?? 0)} noun={"noun" in item ? item.noun : undefined} rail={rail} />
        </Link>
      );
    }
    return (
      <UnstyledButton key={id} data-sidebar-item={id} draggable type="button" className={rowClass} onClick={id === "new" ? startChat : openSearch}>
        <item.icon aria-hidden="true" />
        <span className="nav-label">{item.label}</span>
        {id === "search" && !rail ? (
          <span aria-hidden="true" className="ml-auto text-caption text-muted-foreground">
            Ctrl K
          </span>
        ) : null}
      </UnstyledButton>
    );
  };

  const renderBlock = (block: (typeof blocks)[number]) => {
    if (Array.isArray(block)) {
      return (
        <div key={block[0]} data-rail={rail || undefined} className={cn("flex flex-col gap-0.5", railClass)}>
          {block.map(renderRow)}
        </div>
      );
    }
    if (block === "teams") {
      if (rail) return <TeamList key="teams" rail onNavigate={onNavigate} />;
      return (
        <SidebarSection
          key="teams"
          id="teams"
          title="Teams"
          style={teamsShare === undefined ? undefined : splitStyle(teamsShare, teamsMin(layout.size, layout.row))}
          open={sections.teams}
          onToggle={toggleSection}
          action={
            <>
              <IconButton
                data-new-team=""
                label="New team"
                size={24}
                onClick={() => setCreateTeamOpen(true)}
              >
                <Plus className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
              </IconButton>
              {foldFor("teams")}
            </>
          }
        >
          <TeamList onNavigate={onNavigate} onNewBot={(teamId) => setCreateBotTeamId(teamId)} />
        </SidebarSection>
      );
    }
    if (rail) return null;
    return (
      <SidebarSection key="recents" id="recents" title="Recents" open={sections.recents} onToggle={toggleSection} grow={!single} style={teamsShare === undefined ? undefined : splitStyle(1 - teamsShare, RECENTS_MIN)} action={foldFor("recents")}>
        <div className="-ml-2 -mr-0.5 flex min-h-0 flex-1 flex-col"><SidebarRecents inline={single} /></div>
      </SidebarSection>
    );
  };

  return (
    <div className="contents" {...arrange.areaProps}>
      <nav aria-label="Main" data-rail={rail || undefined} className={cn("flex flex-col gap-0.5", railClass)}>
        {shown.slice(0, headCount).map(renderHeadRow)}
      </nav>
      {rail ? (
        <>
          {blocks.map(renderBlock)}
          {/* Daftar Team rail yang mendorong Settings ke bawah; tanpa dia perlu pengisi. */}
          {shown.includes("teams") ? null : <div className="flex-1" />}
        </>
      ) : (
        <div data-sidebar-scroll={single ? "" : undefined} className={cn("sidebar-scroll -mx-2 flex min-h-0 flex-1 flex-col overflow-y-auto pl-2 pr-0.5", single && "[&>*]:shrink-0")}>
          {blocks.map((block, index) => (
            // Pembatas jadi saudara kedua bagian; key tetap supaya bagian tidak dipasang ulang saat ia muncul.
            <Fragment key={Array.isArray(block) ? block[0] : block}>
              {split && index === 1 ? <SidebarSplitter share={teamsShare} min={teamsMin(layout.size, layout.row)} /> : null}
              {renderBlock(block)}
            </Fragment>
          ))}
          {sections.recents ? null : <div className="flex-1" />}
        </div>
      )}
      {rail ? null : (
        <>
          <CreateTeamModal
            open={createTeamOpen}
            onOpenChange={setCreateTeamOpen}
            onCreated={(team) => {
              setSidebarTeamOpen(team.id, true);
              onNavigate?.();
            }}
          />
          <CreateBotModal
            open={createBotTeamId !== null}
            onOpenChange={(next) => {
              if (!next) setCreateBotTeamId(null);
            }}
            initialTeamId={createBotTeamId ?? undefined}
            onCreated={(_bot, teamId) => {
              setSidebarTeamOpen(teamId, true);
              onNavigate?.();
            }}
          />
        </>
      )}
      {showSettings || hidden.length > 0 ? (
        <div className={cn("flex items-center gap-0.5 border-t-[0.5px] border-border pt-2", rail && "flex-col [&_.nav-label]:sr-only")}>
          {showSettings ? (
            <Link to="/settings" search={{ section: "models" }} className={cn(rowClass, rail && "size-9 min-h-9 justify-center p-0", !rail && "min-w-0 flex-1")} onClick={onNavigate}>
              <Settings aria-hidden="true" />
              <span className="nav-label">Settings</span>
            </Link>
          ) : null}
          {/* RM-8: tidak ada di web jarak jauh (showSettings false). Ada item tersembunyi: Resources pindah ke menu ⋯. */}
          {showSettings && hidden.length === 0 ? <ResourceButton onNavigate={onNavigate} /> : null}
          {hidden.length > 0 ? <SidebarMore hidden={hidden} counts={counts} rail={rail} desktop={showSettings} onSelect={selectHidden} onUsage={openUsage} onCustomize={showSettings ? customize : undefined} onNavigate={onNavigate} /> : null}
        </div>
      ) : null}
      {arrange.menu}
    </div>
  );
}

function SidebarOverlay({ pending, showSettings, onClose }: { pending: number; showSettings: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalPanelFocus({ active: true, modal: true, containerRef: panelRef, initialFocusRef: closeRef, onClose });
  const layout = useSidebarLayout();
  return (
    <div className="min-[900px]:hidden">
      <div data-testid="app-sidebar-backdrop" className="fixed inset-0 z-(--z-rail) bg-[var(--overlay)]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Main navigation"
        tabIndex={-1}
        data-sidebar-row={layout.row}
        className="fixed inset-y-0 left-0 z-(--z-modal) flex w-64 flex-col gap-0.5 border-r-[0.5px] border-border bg-shell px-2 py-2.5 shadow-(--shadow-window)"
      >
        <div className={cn("flex items-center", layout.logo === false ? "justify-end" : "justify-between", "px-2.5")}>
          {layout.logo === false ? null : <SidebarLogo />}
          <IconButton ref={closeRef} label="Close navigation" size={28} onClick={onClose}>
            <X aria-hidden="true" />
          </IconButton>
        </div>
        <NavContent pending={pending} showSettings={showSettings} onNavigate={onClose} />
      </div>
    </div>
  );
}

export function AppSidebar({ pending, showSettings, collapsed = false, mode = "expanded", overlayOpen, onOverlayClose }: AppSidebarProps) {
  const rail = mode === "rail";
  const { toggleRail } = useAppShell();
  const [width, setWidth] = useSidebarWidth();
  const layout = useSidebarLayout();
  const logo = layout.logo !== false;
  const [dragging, setDragging] = useState(false);
  // Ref (bukan state) agar gerakan pointer yang datang sebelum render ulang tidak hilang.
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  const commit = (next: number) => {
    const clamped = clampSidebarWidth(next);
    setWidth(clamped);
    setSidebarWidth(clamped);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, width };
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (start) setWidth(clampSidebarWidth(start.width + event.clientX - start.x));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (!start) return;
    dragStart.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
    commit(start.width + event.clientX - start.x);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = { ArrowLeft: width - WIDTH_KEY_STEP, ArrowRight: width + WIDTH_KEY_STEP, Home: SIDEBAR_WIDTH_MIN, End: SIDEBAR_WIDTH_MAX }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    commit(next);
  };
  const collapseButton = (
    <IconButton label="Collapse sidebar" size={28} showTooltip data-no-drag="" onClick={toggleRail}>
      <PanelLeftClose aria-hidden="true" />
    </IconButton>
  );
  return (
    <>
      <aside
        id="app-sidebar"
        style={rail ? undefined : { width }}
        data-sidebar-mode={collapsed ? "hidden" : mode}
        data-sidebar-row={layout.row}
        className={cn(
          "relative hidden shrink-0 flex-col gap-0.5 overflow-hidden whitespace-nowrap border-r-[0.5px] border-border bg-shell px-2 py-2.5",
          !dragging && "transition-[width] duration-(--duration-base) ease-(--ease-standard)",
          rail && "w-16",
          !collapsed && "min-[900px]:flex",
        )}
      >
        {logo ? (
          <div className={cn("app-toolbar-drag flex min-h-9 items-center", rail ? "justify-center" : "justify-between px-2.5")}>
            <SidebarLogo wordmark={!rail} />
            {rail ? null : collapseButton}
          </div>
        ) : null}
        {rail ? (
          <IconButton label="Expand sidebar" size={36} showTooltip data-no-drag="" className="self-center" onClick={toggleRail}>
            <PanelLeftOpen aria-hidden="true" />
          </IconButton>
        ) : null}
        <NavContent pending={pending} showSettings={showSettings} rail={rail} resizable fold={logo || rail ? undefined : collapseButton} />
        {rail ? null : (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            aria-valuemin={SIDEBAR_WIDTH_MIN}
            aria-valuemax={SIDEBAR_WIDTH_MAX}
            aria-valuenow={width}
            aria-valuetext={`${width} pixels`}
            aria-controls="app-sidebar"
            tabIndex={0}
            data-sidebar-resize=""
            data-no-drag=""
            // Pegangan: zona 8 px di tepi (Orca useSidebarResize, `cursor-col-resize`); garis 2x28 px jadi 2x52 px `primary` saat hover/aktif (mockup `.resizer-v`).
            className={cn(
              "group absolute inset-y-0 right-0 z-(--z-raised) flex w-2 cursor-col-resize touch-none items-center justify-center",
              "after:h-7 after:w-0.5 after:rounded-full after:bg-border after:opacity-65 after:transition-[height,background-color,opacity] after:duration-(--duration-fast) hover:after:h-[52px] hover:after:bg-primary hover:after:opacity-100 focus-visible:after:h-[52px] focus-visible:after:bg-primary focus-visible:after:opacity-100",
              dragging && "after:h-[52px] after:bg-primary after:opacity-100",
            )}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={() => commit(SIDEBAR_WIDTH_DEFAULT)}
            onKeyDown={onKeyDown}
          />
        )}
      </aside>
      {overlayOpen ? <SidebarOverlay pending={pending} showSettings={showSettings} onClose={onOverlayClose} /> : null}
    </>
  );
}

/**
 * Pratinjau di Settings › Sidebar (36.11b, 36.11c): tiruan diam dari sidebar, karena Settings menutupi yang asli. Isi dan angkanya
 * contoh tetap dari mockup, bukan data pengguna. Bingkainya yang bergulir; isinya `inert`.
 */
export function SidebarPreview({ layout, rail, width }: { layout: SidebarLayout; rail: boolean; width: number }) {
  // Angka contoh dari mockup; Skills nol supaya "Only when waiting" terlihat menyembunyikannya.
  const counts: ItemCounts = { inbox: 2, memory: 2, skills: 0 };
  const shown = layout.order.filter((id) => isSidebarItemShown(layout, id, counts[id] ?? 0));
  const logo = layout.logo !== false;
  const fold = rail ? null : <PanelLeftClose aria-hidden="true" className="mx-1.5 size-4 shrink-0 text-muted-foreground" />;
  const row = cn(rowClass, rail && "relative size-9 min-h-9 justify-center p-0");
  return (
    <div
      role="group"
      aria-label="Sidebar preview"
      tabIndex={0}
      style={{ width: rail ? 64 : width }}
      className="h-147.5 max-h-[70vh] max-w-full overflow-y-auto rounded-card border border-border bg-shell @3xl:max-h-[calc(100vh-9rem)]"
    >
      <div
        data-testid="sidebar-preview"
        inert
        aria-hidden="true"
        data-sidebar-row={layout.row}
        data-sidebar-mode={rail ? "rail" : "expanded"}
        className="pointer-events-none flex min-h-full select-none flex-col gap-0.5 whitespace-nowrap px-2 pt-2.5"
      >
        {logo ? (
          <div className={cn("flex min-h-9 shrink-0 items-center", rail ? "justify-center" : "justify-between px-2.5")}>
            <SidebarLogo wordmark={!rail} />
            {fold}
          </div>
        ) : null}
        {rail ? <PanelLeftOpen aria-hidden="true" className="my-2.5 size-4 shrink-0 self-center text-muted-foreground" /> : null}
        <div className={cn("flex flex-1 flex-col gap-0.5", rail && "items-center")}>
          {shown.map((id, index) => {
            const item = sidebarItem(id);
            const end = !logo && index === 0 ? fold : null;
            if ("section" in item) {
              if (rail) return id === "teams" ? <PreviewTeams key={id} layout={layout} rail /> : null;
              return (
                <div key={id} className="flex shrink-0 flex-col gap-0.5 pt-2.5">
                  <div className="flex items-center gap-1.5 px-2.5 text-footnote text-muted-foreground">
                    <ChevronDown className="icon-sm shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {end}
                  </div>
                  {id === "teams" ? <PreviewTeams layout={layout} /> : <PreviewRecents layout={layout} />}
                </div>
              );
            }
            return (
              <div key={id} className={cn("flex shrink-0 items-center gap-0.5", !rail && "w-full")}>
                <span className={row}>
                  <item.icon aria-hidden="true" />
                  {rail ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                  {layout.counts === false ? null : <CountBadge count={counts[id] ?? 0} rail={rail} />}
                </span>
                {end}
              </div>
            );
          })}
        </div>
        <div className={cn("sticky bottom-0 flex shrink-0 items-center gap-0.5 border-t-[0.5px] border-border bg-shell pb-2.5 pt-2", rail && "flex-col")}>
          <span className={cn(row, !rail && "min-w-0 flex-1")}>
            <Settings aria-hidden="true" />
            {rail ? null : <span>Settings</span>}
          </span>
          {shown.length < layout.order.length ? (
            <Ellipsis aria-hidden="true" className="mx-2.5 size-[18px] shrink-0 text-muted-foreground" />
          ) : (
            <Gauge aria-hidden="true" className="mx-2 size-4 shrink-0 text-muted-foreground" />
          )}
        </div>
      </div>
    </div>
  );
}
