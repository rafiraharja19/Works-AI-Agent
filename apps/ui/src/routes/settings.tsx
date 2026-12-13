import { RouteError } from "@/components/route-pages";
import { Fragment, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { BarChart3, Bell, Bot, Code2, Cpu, Database, Globe, FolderLock, MessageSquare, Monitor, Palette, Search, ShieldCheck, Smartphone, Stethoscope, User, Users, X, Zap, type LucideIcon } from "lucide-react";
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
import { UsageSection } from "@/components/settings/usage-section";
import { PersonalSection } from "@/components/settings/personal-section";
import { isRemoteBrowser } from "@/lib/api";
import { PushCard } from "@/components/settings/push-card";
import { Button } from "@/components/ui/button";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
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
type Pane = { id: string; label: string; group: Group; icon: LucideIcon; component: ComponentType; desktopOnly?: boolean; newIn?: string; blurb: string };

/**
 * Daftar pane Settings sesuai mockup `docs/design/mockup-14b.html` (grup dan urutannya). Id tidak berubah agar tautan lama
 * tetap jalan. Notifications (14b.21k) hanya di aplikasi desktop; Developer tampil hanya saat Developer mode nyala (Diagnostics).
 */
const PANES = [
  { id: "chat", label: "Chat", group: "General", icon: MessageSquare, component: ChatSection, blurb: "Choose how Works answers and what it does while you chat." },
  { id: "appearance", label: "Appearance", group: "General", icon: Palette, component: AppearanceSection, blurb: "Change how Works looks: theme, text size and fonts." },
  { id: "notifications", label: "Notifications", group: "General", icon: Bell, component: NotificationsSection, desktopOnly: true, newIn: "1.10", blurb: "Decide when Works lets you know that something needs you or is done." },
  { id: "personal", label: "Personal", group: "General", icon: User, component: PersonalSection, blurb: "See what Works remembers about you so you do not have to repeat yourself." },
  { id: "models", label: "Models & keys", group: "Models", icon: Cpu, component: ModelsAndKeys, blurb: "Connect the AI services Works uses and keep their keys safe." },
  { id: "usage", label: "Usage & budget", group: "Models", icon: BarChart3, component: UsageSection, blurb: "See how much you have used and set a spending limit." },
  { id: "approvals", label: "Approvals & safety", group: "Safety", icon: ShieldCheck, component: ApprovalsSection, blurb: "Choose what Works may do on its own and what it must ask you first." },
  { id: "access", label: "Access", group: "Safety", icon: FolderLock, component: AccessSection, blurb: "Pick the folders and connectors Works is allowed to use." },
  { id: "automations", label: "Automations", group: "Work", icon: Zap, component: AutomationsSection, blurb: "Let Works do things on a schedule or when something happens." },
  { id: "subagents", label: "Subagents", group: "Work", icon: Users, component: SubagentsSection, blurb: "Create helpers that Works can hand part of a job to." },
  { id: "external-agents", label: "Coding agents", group: "Work", icon: Bot, component: ExternalAgentsSection, blurb: "Let Works pass coding jobs to other coding tools on this computer." },
  { id: "browser", label: "Browser & vault", group: "Devices", icon: Globe, component: BrowserSection, blurb: "Let Works browse the web for you and keep logins in a private vault." },
  { id: "remote", label: "Remote", group: "Devices", icon: Smartphone, component: RemoteSection, desktopOnly: true, blurb: "Reach Works from your phone and your chat apps." },
  { id: "data", label: "Data & backups", group: "Devices", icon: Database, component: DataSection, blurb: "Back up, export or clear what Works has saved on this computer." },
  { id: "desktop", label: "Desktop", group: "Devices", icon: Monitor, component: DesktopSection, desktopOnly: true, blurb: "Settings for the Works app on this computer, such as startup and updates." },
  { id: "diagnostics", label: "Diagnostics", group: "Devices", icon: Stethoscope, component: DiagnosticsSection, blurb: "Check that Works is healthy and turn on Developer mode." },
  { id: "developer", label: "Developer", group: "Devices", icon: Code2, component: DeveloperSection, blurb: "Tools for building on top of Works, such as its connector server." },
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
  const paneList = useRef<HTMLDivElement>(null);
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
  // Daftar pane menggulir sendiri ke pane aktif di semua lebar (S-01): baris mendatar di jendela sempit, kolom di lebar.
  useEffect(() => {
    const reveal = () => {
      const box = paneList.current;
      const el = box?.querySelector<HTMLElement>('[aria-current="page"]');
      if (box && el) revealInScroller(box, el);
    };
    reveal();
    // Dialog baru muncul dengan animasi skala: ukur ulang sesudahnya, kalau tidak pane aktif di tepi kanan tetap terpotong.
    const timer = setTimeout(reveal, 300);
    return () => clearTimeout(timer);
  }, [active.id, panes]);
  const choose = (entry: SettingsEntry) => {
    setQuery("");
    setPending(entry);
    void router.navigate({ to: "/settings", search: entry.segment ? { section: entry.paneId as PaneId, seg: entry.segment as ModelsSegment } : { section: entry.paneId as PaneId }, replace: true });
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
          className="fixed left-1/2 top-[calc(var(--window-controls-h)+8px)] z-(--z-modal) flex h-[calc(100vh-var(--window-controls-h)-16px)] w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-2xl border-[0.5px] border-(--border-strong) bg-background shadow-popover outline-none max-md:flex-col"
        >
          {/* Daftar pane di kiri; di layar sempit menjadi baris yang bisa digulir mendatar. */}
          <nav aria-label="Settings panes" className="shrink-0 overflow-hidden border-b-[0.5px] border-border bg-surface p-2 md:flex md:min-h-0 md:w-70 md:flex-col md:border-b-0 md:border-r-[0.5px] md:p-0">
            {/* Judul dan kolom cari tetap di atas dan di luar wadah gulir daftar pane (B5). */}
            <div className="hidden shrink-0 px-3 pb-1 pt-3.5 md:block">
              <DialogPrimitive.Title className="m-0 px-3 pb-3 pt-0.5 text-(length:--settings-modal-title) font-semibold">Settings</DialogPrimitive.Title>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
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
                  className="h-9 w-full rounded-lg border-[0.5px] border-(--border-strong) bg-background pl-9 pr-2 text-callout text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
                />
              </div>
            </div>
            {/* Wadah daftar baris berhenti di bawah searchbox; lapisan atas memudar halus saat digulir. */}
            <div className="relative min-h-0 md:flex-1">
              <div ref={paneList} data-settings-pane-scroll="" className="overflow-x-auto md:h-full md:overflow-x-hidden md:overflow-y-auto md:px-3 md:pb-3.5 md:pt-5">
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
                <ul className={cn("flex gap-1 md:flex-col md:gap-1", searching && "md:hidden")}>
                  {panes.map(({ id, label, group, icon: Icon, ...rest }, index) => (
                    <Fragment key={id}>
                      {group !== panes[index - 1]?.group && <li className={cn("hidden px-3 pb-1.5 pt-5 text-caption font-medium uppercase tracking-[0.18em] text-muted-foreground md:block", index === 0 && "pt-0")}>{group}</li>}
                      <li className="shrink-0">
                        <Link
                          to="/settings"
                          search={{ section: id }}
                          replace
                          className={cn(
                            "flex items-center gap-2 whitespace-nowrap rounded-lg border-[0.5px] border-transparent px-3 py-1.5 text-callout text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 aria-[current=page]:border-border aria-[current=page]:bg-background aria-[current=page]:font-medium aria-[current=page]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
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
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 hidden h-5 bg-gradient-to-b from-surface to-transparent md:block" />
            </div>
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex min-h-[52px] shrink-0 items-center border-b-[0.5px] border-border px-5 py-2">
              <div className="min-w-0">
                <div className="text-(length:--settings-pane-title) font-semibold">{active.label}</div>
                <p data-pane-blurb className="text-(length:--settings-pane-desc) font-normal text-muted-foreground">{active.blurb}</p>
              </div>
              <DialogPrimitive.Close className="ml-auto inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-surface-2 hover:text-foreground">
                <X className="size-4" aria-hidden="true" />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            </div>
            <div ref={body} className="settings-scale min-h-0 flex-1 overflow-y-auto bg-grouped px-5 py-4">
              <Active />
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}
