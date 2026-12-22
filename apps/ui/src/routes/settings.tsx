import { RouteError } from "@/components/route-pages";
import { Fragment, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { BarChart3, Bell, Bot, Code2, Cpu, ChevronRight, Database, Globe, FolderLock, ArrowLeft, MessageSquare, Monitor, PanelLeft, Palette, Search, ShieldCheck, Smartphone, Stethoscope, User, Users, UsersRound, Zap, type LucideIcon } from "lucide-react";
import { ChatSection } from "@/components/settings/chat-section";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ApprovalsSection } from "@/components/settings/approvals-section";
import { isNewIn, revealInScroller } from "@/components/settings/pane-nav";
import { AutomationsSection } from "@/components/settings/automations-section";
import { AccessSection } from "@/components/settings/access-section";
import { DataSection } from "@/components/settings/data-section";
import { DiagnosticsSection, useDeveloperMode } from "@/components/settings/diagnostics-section";
import { DesktopSection, desktopAvailable } from "@/components/settings/desktop-section";
import { BrowserSection } from "@/components/settings/browser-section";
import { DeveloperSection } from "@/components/settings/developer-section";
import { ExternalAgentsSection } from "@/components/settings/external-agents-section";
import { NotificationsSection } from "@/components/settings/notifications-section";
import { ProvidersSection } from "@/components/settings/providers-section";
import { RemoteSection } from "@/components/settings/remote-section";
import { SubagentsSection } from "@/components/settings/subagents-section";
import { TeamSection } from "@/components/settings/team-section";
import { UsageSection } from "@/components/settings/usage-section";
import { PersonalSection } from "@/components/settings/personal-section";
import { isRemoteBrowser } from "@/lib/api";
import { PushCard } from "@/components/settings/push-card";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { IconButton } from "@/components/icon-button";
import { buildSettingsIndex, findTarget, revealTarget, searchSettings, splitMatch, type SettingsEntry } from "@/lib/settings-index";
import { cn } from "@/lib/utils";

type ModelsSegment = "pm" | "roles" | "keys" | "google";
const MODELS_SEGMENTS: readonly string[] = ["pm", "roles", "keys", "google"];

/** Pane Models & keys (22.2-r): segmen aktif ada di URL (`?section=models&seg=keys`) supaya tautan dan Search settings membuka segmen yang benar. */
function ModelsAndKeys() {
  const { seg, add } = Route.useSearch();
  const router = useRouter();
  return <ProvidersSection initialSegment={seg} openAdd={add} onSegmentChange={(next) => void router.navigate({ to: "/settings", search: { section: "models", seg: next }, replace: true })} />;
}

type Group = "General" | "Models" | "Safety" | "Work" | "Devices";
type Pane = { id: string; label: string; group: Group; icon: LucideIcon; component: ComponentType; desktopOnly?: boolean; newIn?: string };

/**
 * Daftar pane Settings sesuai mockup `docs/design/mockup-14b.html` (grup dan urutannya). Id tidak berubah agar tautan lama
 * tetap jalan. Notifications (14b.21k) hanya di aplikasi desktop; Developer tampil hanya saat Developer mode nyala (Diagnostics).
 */
const PANES = [
  { id: "chat", label: "Chat", group: "General", icon: MessageSquare, component: ChatSection },
  { id: "appearance", label: "Appearance", group: "General", icon: Palette, component: AppearanceSection },
  { id: "notifications", label: "Notifications", group: "General", icon: Bell, component: NotificationsSection, desktopOnly: true, newIn: "1.10" },
  { id: "personal", label: "Personal", group: "General", icon: User, component: PersonalSection },
  { id: "models", label: "Models & keys", group: "Models", icon: Cpu, component: ModelsAndKeys },
  { id: "usage", label: "Usage & budget", group: "Models", icon: BarChart3, component: UsageSection },
  { id: "approvals", label: "Approvals & safety", group: "Safety", icon: ShieldCheck, component: ApprovalsSection },
  { id: "access", label: "Access", group: "Safety", icon: FolderLock, component: AccessSection },
  { id: "automations", label: "Automations", group: "Work", icon: Zap, component: AutomationsSection },
  { id: "teams", label: "Teams & bots", group: "Work", icon: UsersRound, component: TeamSection },
  { id: "subagents", label: "Subagents", group: "Work", icon: Users, component: SubagentsSection },
  { id: "external-agents", label: "Coding agents", group: "Work", icon: Bot, component: ExternalAgentsSection },
  { id: "browser", label: "Browser & vault", group: "Devices", icon: Globe, component: BrowserSection },
  { id: "remote", label: "Remote", group: "Devices", icon: Smartphone, component: RemoteSection, desktopOnly: true },
  { id: "data", label: "Data & backups", group: "Devices", icon: Database, component: DataSection },
  { id: "desktop", label: "Desktop", group: "Devices", icon: Monitor, component: DesktopSection, desktopOnly: true },
  { id: "diagnostics", label: "Diagnostics", group: "Devices", icon: Stethoscope, component: DiagnosticsSection },
  { id: "developer", label: "Developer", group: "Devices", icon: Code2, component: DeveloperSection },
] as const satisfies readonly Pane[];

type PaneId = (typeof PANES)[number]["id"];

// Sumber pane dimuat malas (chunk terpisah) saat kolom Search settings dipakai pertama kali.
const SOURCE_LOADERS = import.meta.glob(["../components/settings/*.tsx", "!../components/settings/*.test.tsx"], { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;
const sourceName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.tsx$/, "");

export const Route = createFileRoute("/settings")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { section: PaneId; seg?: ModelsSegment; add?: boolean } => {
    const raw = typeof search.section === "string" ? search.section : "";
    // Section tak dikenal membuka pane pertama; URL dinormalkan di SettingsPage.
    // Alias lama: section=plugins (Connectors) lolos sebagai penanda lalu dialihkan di beforeLoad ke Skills & tools.
    if (raw === "plugins") return { section: raw as PaneId };
    // Alias lama: section=keys membuka Models & keys di segmen API keys (22.2-r).
    if (raw === "keys") return { section: "models", seg: "keys" };
    const section = PANES.some((pane) => pane.id === raw) ? (raw as PaneId) : PANES[0].id;
    // add=1 (banner "Finish setup", P-03) membuka sheet Add provider di segmen Providers & models.
    if (section === "models" && (search.add === "1" || search.add === 1 || search.add === true)) return { section, seg: "pm", add: true };
    return section === "models" && typeof search.seg === "string" && MODELS_SEGMENTS.includes(search.seg) ? { section, seg: search.seg as ModelsSegment } : { section };
  },
  beforeLoad: ({ search }) => {
    if ((search.section as string) === "plugins") throw redirect({ to: "/skills-tools", search: { tab: "installed" }, replace: true });
  },
  component: SettingsRoute,
});

/** Gerbang remote (W-01): Settings hanya ada di komputer; di peramban remote tampil catatan dengan tombol kembali. */
function SettingsRoute() {
  const router = useRouter();
  if (!isRemoteBrowser()) return <SettingsPage />;
  const back = () => {
    if (window.history.length > 1) router.history.back();
    else void router.navigate({ to: "/" });
  };
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto p-6 text-center">
      <div role="heading" aria-level={1} className="text-headline font-semibold">Settings are only on the computer</div>
      <p className="max-w-sm text-callout text-muted-foreground">Open Works on the computer where it is installed to change its settings.</p>
      <div className="w-full max-w-md text-left">
        <PushCard />
      </div>
      <Button variant="secondary" onClick={back}>Back</Button>
    </div>
  );
}

function SettingsPage() {
  const { section, seg } = Route.useSearch();
  const router = useRouter();
  // Normalkan ?section yang tak dikenal tanpa entri riwayat baru.
  useEffect(() => {
    const params = new URLSearchParams(router.history.location.search);
    if (params.get("section") !== section || params.get("seg") !== (seg ?? null)) void router.navigate({ to: "/settings", search: seg ? { section, seg } : { section }, replace: true });
  }, [router, section, seg]);
  // Halaman dibuka lewat rute, jadi elemen pemicu dicatat sendiri untuk mengembalikan fokus saat ditutup.
  const opener = useRef<Element | null>(typeof document === "undefined" ? null : document.activeElement);
  // Pane "Desktop" dan "Remote" hanya ada di aplikasi desktop (jembatan Electron).
  const devMode = useDeveloperMode();
  const panes = useMemo(() => PANES.filter((pane) => (!("desktopOnly" in pane && pane.desktopOnly) || desktopAvailable()) && (pane.id !== "developer" || devMode)), [devMode]);
  // section=developer tanpa Developer mode membuka Diagnostics (saklar disorot di sana).
  const active = panes.find((pane) => pane.id === (section === "developer" && !devMode ? "diagnostics" : section)) ?? panes[0];
  const Active = active.component;
  const [query, setQuery] = useState("");
  const [sources, setSources] = useState<Record<string, string> | null>(null);
  const [cursor, setCursor] = useState(0);
  const [pending, setPending] = useState<SettingsEntry | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const paneList = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sheetToggle = useRef<HTMLButtonElement>(null);
  // Lebar sempit (< md): daftar pane menjadi panel samping.
  const [sheet, setSheet] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const appVersion = typeof window !== "undefined" ? window.works?.desktop?.version : undefined;
  const searching = query.trim() !== "";
  useEffect(() => {
    if (!searching || sources) return;
    let live = true;
    void Promise.all(Object.entries(SOURCE_LOADERS).map(async ([path, load]) => [sourceName(path), await load()] as const)).then((pairs) => { if (live) setSources(Object.fromEntries(pairs)); });
    return () => { live = false; };
  }, [searching, sources]);
  const index = useMemo(() => buildSettingsIndex(sources ?? {}, panes), [sources, panes]);
  const results = useMemo(() => searchSettings(index, query), [index, query]);
  // Setelah pindah pane, isi pane dimuat bertahap: coba cari target tiap 100 ms (maks. 3 dtk), lalu gulir dan sorot.
  useEffect(() => {
    if (!pending || pending.paneId !== active.id) return;
    body.current?.scrollTo?.({ top: 0 });
    let tries = 0;
    const timer = setInterval(() => {
      const el = body.current ? findTarget(body.current, pending) : null;
      if (el) revealTarget(el, window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
      if (el || ++tries >= 30 || pending.kind === "pane") { clearInterval(timer); setPending(null); }
    }, 100);
    return () => clearInterval(timer);
  }, [pending, active.id]);
  // Daftar pane menggulir sendiri ke pane aktif, juga saat panel samping dibuka.
  useEffect(() => {
    const reveal = () => {
      const box = paneList.current;
      const el = box?.querySelector<HTMLElement>('[aria-current="page"]');
      if (box && el) revealInScroller(box, el);
    };
    reveal();
    const onResize = () => {
      // Jendela dilebarkan: panel samping kembali menjadi kolom, isi tidak boleh tertinggal `inert`.
      if (window.matchMedia?.("(min-width: 768px)").matches) setSheet(false);
      reveal();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [active.id, panes, sheet]);
  // Fokus awal di Search settings; bila kolomnya tersembunyi (lebar sempit), di judul. Saat ditutup, kembali ke pemicu.
  useEffect(() => {
    searchBox.current?.focus();
    if (document.activeElement !== searchBox.current) heading.current?.focus();
    const from = opener.current;
    return () => {
      // Satu frame: sidebar aplikasi baru terlihat lagi setelah shell dirender ulang.
      requestAnimationFrame(() => {
        if (!document.querySelector("[data-settings-page]") && from instanceof HTMLElement && from !== document.body && from.isConnected) from.focus();
      });
    };
  }, []);
  useEffect(() => {
    if (sheet) searchBox.current?.focus();
  }, [sheet]);
  const leaveSheet = () => {
    if (!sheet) return;
    setSheet(false);
    heading.current?.focus();
  };
  const choose = (entry: SettingsEntry) => {
    setQuery("");
    setPending(entry);
    leaveSheet();
    void router.navigate({ to: "/settings", search: entry.segment ? { section: entry.paneId as PaneId, seg: entry.segment as ModelsSegment } : { section: entry.paneId as PaneId }, replace: true });
  };
  // Tutup = kembali ke halaman sebelumnya; tanpa riwayat (tautan dalam yang dibuka langsung) ke beranda.
  const close = () => {
    if (router.history.canGoBack()) router.history.back();
    else void router.navigate({ to: "/" });
  };

  // Urutan Esc: menu atau dialog (Radix memanggil preventDefault), pencarian, panel samping, lalu kembali ke aplikasi.
  const onEscape = useRef<() => void>(() => undefined);
  onEscape.current = () => {
    if (query) setQuery("");
    else if (sheet) {
      setSheet(false);
      sheetToggle.current?.focus();
    } else close();
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      onEscape.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div data-settings-page="" className="relative flex h-full min-h-0 bg-grouped">
      {/* Daftar pane di kiri; di layar sempit menjadi panel samping di bawah header. */}
      <nav aria-label="Settings panes" className={cn("flex min-h-0 w-64 shrink-0 flex-col overflow-hidden border-r-[0.5px] border-border bg-surface", !sheet && "max-md:hidden", sheet && "max-md:absolute max-md:bottom-0 max-md:left-0 max-md:top-(--window-controls-h) max-md:z-(--z-raised) max-md:w-72")}>
        {/* Tombol kembali dan kolom cari tetap di atas dan di luar wadah gulir daftar pane (B5). */}
        <div className="app-toolbar-drag flex h-(--window-controls-h) shrink-0 items-center px-3 max-md:hidden">
          <UnstyledButton type="button" onClick={close} className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-callout text-muted-foreground hover:bg-surface-2 hover:text-foreground">
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to app
          </UnstyledButton>
        </div>
        <div className="shrink-0 px-3 pb-1 max-md:pt-3">
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchBox}
              type="search"
              role="combobox"
              aria-label="Search settings"
              aria-expanded={searching}
              aria-controls="settings-results"
              aria-activedescendant={searching && results[cursor] ? `settings-result-${cursor}` : undefined}
              placeholder="Search settings"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setCursor(0); }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  if (results.length) setCursor((cursor + (event.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
                } else if (event.key === "Enter" && results[cursor]) {
                  event.preventDefault();
                  choose(results[cursor]);
                }
              }}
              className="h-8 w-full rounded-lg border-[0.5px] border-(--border-strong) bg-background pl-9 pr-2 text-callout text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
          </div>
        </div>
        {/* Wadah daftar baris berhenti di bawah searchbox; lapisan atas memudar halus saat digulir. */}
        <div className="relative min-h-0 flex-1">
          <div ref={paneList} data-settings-pane-scroll="" className="h-full overflow-y-auto overflow-x-hidden px-3 pb-4 pt-3">
            {searching ? (
              <div id="settings-results" role="listbox" aria-label="Search results">
                <div className="px-3 pb-1 pt-0 text-caption text-muted-foreground">{results.length === 1 ? "1 result" : results.length ? `${results.length} results` : "No results"}</div>
                {results.map((entry, i) => {
                  const Icon = PANES.find((pane) => pane.id === entry.paneId)?.icon ?? Search;
                  const paneLabel = panes.find((pane) => pane.id === entry.paneId)?.label;
                  return (
                    <div
                      key={`${entry.paneId}|${entry.label}`}
                      id={`settings-result-${i}`}
                      role="option"
                      aria-selected={i === cursor}
                      tabIndex={-1}
                      onMouseEnter={() => setCursor(i)}
                      onClick={() => choose(entry)}
                      onKeyDown={() => undefined}
                      className={cn("flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 py-1 text-callout text-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground", i === cursor && "bg-accent-soft")}
                    >
                      <Icon aria-hidden="true" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{splitMatch(entry.label, query).map((part, n) => (part.hit ? <mark key={n} className="bg-transparent font-semibold text-accent-link">{part.text}</mark> : part.text))}</span>
                        {entry.kind !== "pane" ? <small className="truncate text-caption text-muted-foreground">{paneLabel}</small> : null}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
            <ul className={cn("flex flex-col gap-0.5", searching && "hidden")}>
              {panes.map(({ id, label, group, icon: Icon, ...rest }, index) => (
                <Fragment key={id}>
                  {group !== panes[index - 1]?.group && <li className={cn("px-3 pb-1 pt-3.5 text-caption font-medium text-muted-foreground", index === 0 && "pt-0")}>{group}</li>}
                  <li>
                    <Link
                      to="/settings"
                      search={{ section: id }}
                      replace
                      onClick={leaveSheet}
                      className={cn(
                        "flex min-h-8 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1 text-callout text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium aria-[current=page]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
                      )}
                      aria-current={id === active.id ? "page" : undefined}
                    >
                      <Icon aria-hidden="true" />
                      {label}
                      {isNewIn("newIn" in rest ? rest.newIn : undefined, appVersion) ? <span className="ml-auto rounded-full bg-accent-soft px-1.5 text-caption text-accent-link">New</span> : null}
                    </Link>
                  </li>
                </Fragment>
              ))}
            </ul>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-surface to-transparent" />
        </div>
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Header 48 px sejajar tombol jendela; area kosongnya menggeser jendela. */}
        <div className={cn("app-toolbar flex h-(--window-controls-h) shrink-0 items-center gap-2 border-b-[0.5px] border-transparent pl-6 text-callout text-muted-foreground max-md:pl-3", scrolled && "border-border")}>
          <div className="flex shrink-0 items-center gap-1 md:hidden">
            <IconButton ref={sheetToggle} label="Browse settings" size={28} aria-expanded={sheet} onClick={() => setSheet((value) => !value)}>
              <PanelLeft />
            </IconButton>
            <UnstyledButton type="button" onClick={close} className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 hover:bg-surface-2 hover:text-foreground">
              <ArrowLeft aria-hidden="true" className="icon-sm" />
              Back to app
            </UnstyledButton>
          </div>
          <h1 ref={heading} tabIndex={-1} className="m-0 text-callout font-normal outline-none">Settings</h1>
          <ChevronRight aria-hidden="true" className="icon-sm shrink-0" />
          <span className="truncate font-medium text-foreground">{active.label}</span>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={body} inert={sheet} onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 4)} className="settings-scale min-h-0 flex-1 overflow-y-auto px-6 pb-12 pt-4 max-md:px-5">
            <div className="mx-auto w-full max-w-180">
              <Active />
            </div>
          </div>
          {sheet ? <div data-testid="settings-sheet-backdrop" aria-hidden="true" className="absolute inset-0 bg-[var(--overlay)] md:hidden" onClick={() => setSheet(false)} /> : null}
        </div>
      </div>
    </div>
  );
}
