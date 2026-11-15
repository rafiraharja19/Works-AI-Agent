import { RouteError } from "@/components/route-pages";
import { Fragment, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { BarChart3, Bell, Bot, Code2, Cpu, Database, Globe, FolderLock, MessageSquare, Monitor, Palette, Search, ShieldCheck, Smartphone, Stethoscope, User, Users, X, Zap, type LucideIcon } from "lucide-react";
import { ChatSection } from "@/components/settings/chat-section";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ApprovalsSection } from "@/components/settings/approvals-section";
import { PaneNav } from "@/components/settings/pane-nav";
import { AutomationsSection } from "@/components/settings/automations-section";
import { AccessSection } from "@/components/settings/access-section";
import { DataSection } from "@/components/settings/data-section";
import { DiagnosticsSection, useDeveloperMode } from "@/components/settings/diagnostics-section";
import { DesktopSection, desktopAvailable } from "@/components/settings/desktop-section";
import { BrowserSection } from "@/components/settings/browser-section";
import { DeveloperSection } from "@/components/settings/developer-section";
import { ExternalAgentsSection } from "@/components/settings/external-agents-section";
import { KeysSection } from "@/components/settings/keys-section";
import { NotificationsSection } from "@/components/settings/notifications-section";
import { ProvidersSection } from "@/components/settings/providers-section";
import { RemoteSection } from "@/components/settings/remote-section";
import { SubagentsSection } from "@/components/settings/subagents-section";
import { UsageSection } from "@/components/settings/usage-section";
import { PersonalSection } from "@/components/settings/personal-section";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { buildSettingsIndex, findTarget, revealTarget, searchSettings, splitMatch, type SettingsEntry } from "@/lib/settings-index";
import { cn } from "@/lib/utils";

function ModelsAndKeys() {
  return (
    <div className="space-y-4">
      <ProvidersSection />
      <KeysSection />
    </div>
  );
}

type Group = "General" | "Models" | "Safety" | "Work" | "Devices";
type Pane = { id: string; label: string; group: Group; icon: LucideIcon; component: ComponentType; desktopOnly?: boolean; isNew?: boolean };

/**
 * Daftar pane Settings sesuai mockup `docs/design/mockup-14b.html` (grup dan urutannya). Id tidak berubah agar tautan lama
 * tetap jalan. Notifications (14b.21k) hanya di aplikasi desktop; Developer tampil hanya saat Developer mode nyala (Diagnostics).
 */
const PANES = [
  { id: "chat", label: "Chat", group: "General", icon: MessageSquare, component: ChatSection },
  { id: "appearance", label: "Appearance", group: "General", icon: Palette, component: AppearanceSection },
  { id: "notifications", label: "Notifications", group: "General", icon: Bell, component: NotificationsSection, desktopOnly: true, isNew: true },
  { id: "personal", label: "Personal", group: "General", icon: User, component: PersonalSection },
  { id: "models", label: "Models & keys", group: "Models", icon: Cpu, component: ModelsAndKeys },
  { id: "usage", label: "Usage & budget", group: "Models", icon: BarChart3, component: UsageSection },
  { id: "approvals", label: "Approvals & safety", group: "Safety", icon: ShieldCheck, component: ApprovalsSection },
  { id: "access", label: "Access", group: "Safety", icon: FolderLock, component: AccessSection },
  { id: "automations", label: "Automations", group: "Work", icon: Zap, component: AutomationsSection },
  { id: "subagents", label: "Subagents", group: "Work", icon: Users, component: SubagentsSection },
  { id: "external-agents", label: "Coding agents", group: "Work", icon: Bot, component: ExternalAgentsSection },
  { id: "browser", label: "Browser & vault", group: "Devices", icon: Globe, component: BrowserSection },
  { id: "remote", label: "Remote", group: "Devices", icon: Smartphone, component: RemoteSection, desktopOnly: true },
  { id: "data", label: "Data & backups", group: "Devices", icon: Database, component: DataSection },
  { id: "desktop", label: "Desktop", group: "Devices", icon: Monitor, component: DesktopSection, desktopOnly: true },
  { id: "diagnostics", label: "Diagnostics", group: "Devices", icon: Stethoscope, component: DiagnosticsSection },
  { id: "developer", label: "Developer", group: "Devices", icon: Code2, component: DeveloperSection },
] as const satisfies readonly Pane[];

/** Pane panjang yang mendapat navigasi antarkartu (14g). Developer menyusul setelah L4.5 (berkasnya sedang dikerjakan jalur B). */
const LONG_PANES: ReadonlySet<string> = new Set(["models", "access", "subagents"]);

type PaneId = (typeof PANES)[number]["id"];

// Sumber pane dimuat malas (chunk terpisah) saat kolom Search settings dipakai pertama kali.
const SOURCE_LOADERS = import.meta.glob(["../components/settings/*.tsx", "!../components/settings/*.test.tsx"], { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;
const sourceName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.tsx$/, "");

export const Route = createFileRoute("/settings")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { section: PaneId } => {
    const raw = typeof search.section === "string" ? search.section : "";
    // Section tak dikenal (termasuk `keys` lama) membuka pane pertama; URL dinormalkan di SettingsPage.
    // Alias lama: section=plugins (Connectors) lolos sebagai penanda lalu dialihkan di beforeLoad ke Skills & tools.
    if (raw === "plugins") return { section: raw as PaneId };
    return { section: PANES.some((pane) => pane.id === raw) ? (raw as PaneId) : PANES[0].id };
  },
  beforeLoad: ({ search }) => {
    if ((search.section as string) === "plugins") throw redirect({ to: "/skills-tools", search: { tab: "installed" }, replace: true });
  },
  component: SettingsPage,
});

function SettingsPage() {
  const { section } = Route.useSearch();
  const router = useRouter();
  const { t } = useI18n();
  // Normalkan ?section yang tak dikenal tanpa entri riwayat baru.
  useEffect(() => {
    if (new URLSearchParams(router.history.location.search).get("section") !== section) void router.navigate({ to: "/settings", search: { section }, replace: true });
  }, [router, section]);
  // Radix hanya mengembalikan fokus ke Trigger; modal ini dibuka lewat rute, jadi elemen pemicu dicatat sendiri.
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
  const choose = (entry: SettingsEntry) => {
    setQuery("");
    setPending(entry);
    void router.navigate({ to: "/settings", search: { section: entry.paneId as PaneId }, replace: true });
  };
  // Tutup = kembali ke halaman sebelumnya; tanpa riwayat (tautan dalam yang dibuka langsung) ke beranda.
  const close = () => {
    if (window.history.length > 1) router.history.back();
    else void router.navigate({ to: "/" });
  };

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogPortal>
        <DialogOverlay />
        {/* Mockup `settings`: modal 900×600, radius 16, hairline-strong; menyusut di jendela kecil dan isi bergulir. */}
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Esc mengosongkan kolom Search settings dulu; dialog baru tertutup pada Esc berikutnya.
          onEscapeKeyDown={(event) => { if (query) { event.preventDefault(); setQuery(""); } }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current instanceof HTMLElement && opener.current !== document.body) opener.current.focus();
          }}
          className="fixed left-1/2 top-(--settings-top) z-(--z-modal) flex h-[min(var(--settings-h),calc(100vh-var(--settings-room)))] w-[min(var(--settings-w),calc(100vw-32px))] -translate-x-1/2 translate-y-(--settings-shift) overflow-hidden rounded-2xl border-[0.5px] border-(--border-strong) bg-background shadow-popover outline-none max-md:flex-col"
        >
          {/* Daftar pane di kiri; di layar sempit menjadi baris yang bisa digulir mendatar. */}
          <nav aria-label="Settings panes" className="shrink-0 overflow-x-auto border-b-[0.5px] border-border bg-surface p-2 md:w-[220px] md:overflow-y-auto md:border-b-0 md:border-r-[0.5px] md:px-2 md:py-3.5">
            <DialogPrimitive.Title className="m-0 hidden px-2.5 pb-3 pt-0.5 text-headline font-semibold md:block">Settings</DialogPrimitive.Title>
            <div className="relative mx-0.5 mb-1.5 hidden md:block">
              <Search aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 size-[15px] -translate-y-1/2 text-muted-foreground" />
              <input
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
                className="h-[30px] w-full rounded-control border-[0.5px] border-(--border-strong) bg-background pl-7 pr-2 text-callout text-foreground outline-none placeholder:text-muted-foreground focus:border-accent [&::-webkit-search-cancel-button]:hidden"
              />
            </div>
            {searching ? (
              <div id="settings-results" role="listbox" aria-label="Search results">
                <div className="px-2.5 pb-1 pt-2.5 text-caption text-muted-foreground">{results.length === 1 ? "1 result" : results.length ? `${results.length} results` : "No results"}</div>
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
                      className={cn("flex min-h-[34px] cursor-pointer items-center gap-[9px] rounded-md px-2.5 py-1 text-callout text-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground", i === cursor && "bg-accent/12")}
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
            <ul className={cn("flex gap-1 md:flex-col", searching && "md:hidden")}>
              {panes.map(({ id, label, group, icon: Icon, ...rest }, index) => (
                <Fragment key={id}>
                  {group !== panes[index - 1]?.group && <li className="hidden px-2.5 pb-1 pt-2.5 text-caption text-muted-foreground md:block">{group}</li>}
                  <li className="shrink-0">
                    <Link
                      to="/settings"
                      search={{ section: id }}
                      replace
                      className={cn(
                        "flex h-[30px] items-center gap-[9px] whitespace-nowrap rounded-md border-[0.5px] border-transparent px-2.5 text-callout text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 [&.active]:border-border [&.active]:bg-background [&.active]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
                      )}
                      activeOptions={{ includeSearch: true }}
                      aria-current={id === active.id ? "page" : undefined}
                    >
                      <Icon aria-hidden="true" />
                      {label}
                      {"isNew" in rest && rest.isNew ? <span className="ml-auto rounded-full bg-accent/12 px-1.5 text-caption text-accent-link">New</span> : null}
                    </Link>
                  </li>
                </Fragment>
              ))}
            </ul>
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex h-[52px] shrink-0 items-center border-b-[0.5px] border-border px-5 font-semibold">
              {active.label}
              <DialogPrimitive.Close className="ml-auto inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-surface-2 hover:text-foreground">
                <X className="size-4" aria-hidden="true" />
                <span className="sr-only">{t("common.close")}</span>
              </DialogPrimitive.Close>
            </div>
            <div ref={body} className="min-h-0 flex-1 overflow-y-auto bg-grouped px-5 py-4">
              {LONG_PANES.has(active.id) ? <PaneNav body={body} paneId={active.id} /> : null}
              <Active />
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}
