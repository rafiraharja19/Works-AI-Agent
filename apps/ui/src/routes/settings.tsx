import { useRef, type ComponentType } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Activity, BarChart3, Bot, Code2, Database, Globe, FolderLock, KeyRound, Monitor, Palette, Puzzle, ShieldCheck, Smartphone, User, Users, X, type LucideIcon } from "lucide-react";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ApprovalsSection } from "@/components/settings/approvals-section";
import { AccessSection } from "@/components/settings/access-section";
import { DataSection } from "@/components/settings/data-section";
import { DiagnosticsSection } from "@/components/settings/diagnostics-section";
import { DesktopSection, desktopAvailable } from "@/components/settings/desktop-section";
import { BrowserSection } from "@/components/settings/browser-section";
import { DeveloperSection } from "@/components/settings/developer-section";
import { ExternalAgentsSection } from "@/components/settings/external-agents-section";
import { KeysSection } from "@/components/settings/keys-section";
import { PluginsSection } from "@/components/settings/plugins-section";
import { ProvidersSection } from "@/components/settings/providers-section";
import { RemoteSection } from "@/components/settings/remote-section";
import { SubagentsSection } from "@/components/settings/subagents-section";
import { UsageSection } from "@/components/settings/usage-section";
import { PersonalSection } from "@/components/settings/personal-section";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function ModelsAndKeys() {
  return (
    <div className="space-y-4">
      <ProvidersSection />
      <KeysSection />
    </div>
  );
}

type Pane = { id: string; label: string; icon: LucideIcon; component: ComponentType; desktopOnly?: boolean };

/**
 * Daftar pane Settings, urutannya mengikuti peta informasi di docs/design/apple-design.md §3.1 (General, Usage, Personal,
 * Automation, dan Developer belum dibuat (Browser & vault ada sejak 15.7): pane baru menunggu isinya, lihat Fase 15).
 * "Subagents" belum ada di peta; ditaruh di posisi Automation sampai 15.5 menggabungkannya.
 */
const PANES = [
  { id: "appearance", label: "Appearance", icon: Palette, component: AppearanceSection },
  { id: "models", label: "Models & keys", icon: KeyRound, component: ModelsAndKeys },
  { id: "usage", label: "Usage", icon: BarChart3, component: UsageSection },
  { id: "personal", label: "Personal", icon: User, component: PersonalSection },
  { id: "approvals", label: "Approvals & safety", icon: ShieldCheck, component: ApprovalsSection },
  { id: "access", label: "Access", icon: FolderLock, component: AccessSection },
  { id: "subagents", label: "Subagents", icon: Users, component: SubagentsSection },
  { id: "browser", label: "Browser & vault", icon: Globe, component: BrowserSection },
  { id: "plugins", label: "Plugins & skills", icon: Puzzle, component: PluginsSection },
  { id: "external-agents", label: "External agents", icon: Bot, component: ExternalAgentsSection },
  { id: "remote", label: "Remote", icon: Smartphone, component: RemoteSection, desktopOnly: true },
  { id: "developer", label: "Developer", icon: Code2, component: DeveloperSection },
  { id: "desktop", label: "Desktop", icon: Monitor, component: DesktopSection, desktopOnly: true },
  { id: "data", label: "Data", icon: Database, component: DataSection },
  { id: "diagnostics", label: "Diagnostics", icon: Activity, component: DiagnosticsSection },
] as const satisfies readonly Pane[];

type PaneId = (typeof PANES)[number]["id"];

/** Tautan lama (Inbox, notifikasi, wizard) memakai `section=keys`; kuncinya kini satu pane dengan Models. */
const LEGACY: Record<string, PaneId> = { keys: "models" };

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { section: PaneId } => {
    const raw = typeof search.section === "string" ? search.section : "";
    const mapped = LEGACY[raw] ?? raw;
    return { section: PANES.some((pane) => pane.id === mapped) ? (mapped as PaneId) : "models" };
  },
  component: SettingsPage,
});

function SettingsPage() {
  const { section } = Route.useSearch();
  const router = useRouter();
  const { t } = useI18n();
  // Radix hanya mengembalikan fokus ke Trigger; modal ini dibuka lewat rute, jadi elemen pemicu dicatat sendiri.
  const opener = useRef<Element | null>(typeof document === "undefined" ? null : document.activeElement);
  // Pane "Desktop" dan "Remote" hanya ada di aplikasi desktop (jembatan Electron).
  const panes = PANES.filter((pane) => !("desktopOnly" in pane && pane.desktopOnly) || desktopAvailable());
  const active = panes.find((pane) => pane.id === section) ?? panes[0];
  const Active = active.component;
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
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current instanceof HTMLElement && opener.current !== document.body) opener.current.focus();
          }}
          className="fixed left-1/2 top-1/2 z-(--z-modal) flex h-[min(600px,calc(100vh-32px))] w-[min(900px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border-[0.5px] border-(--border-strong) bg-surface-2 shadow-popover outline-none max-md:flex-col"
        >
          {/* Daftar pane di kiri; di layar sempit menjadi baris yang bisa digulir mendatar. */}
          <nav aria-label="Settings panes" className="shrink-0 overflow-x-auto border-b-[0.5px] border-border bg-surface p-2 md:w-[220px] md:overflow-y-auto md:border-b-0 md:border-r-[0.5px] md:px-2 md:py-3.5">
            <DialogPrimitive.Title className="m-0 hidden px-2.5 pb-3 pt-0.5 text-headline font-semibold md:block">Settings</DialogPrimitive.Title>
            <ul className="flex gap-1 md:flex-col">
              {panes.map(({ id, label, icon: Icon }) => (
                <li key={id} className="shrink-0">
                  <Link
                    to="/settings"
                    search={{ section: id }}
                    replace
                    className={cn(
                      "flex h-[30px] items-center gap-[9px] whitespace-nowrap rounded-md border-[0.5px] border-transparent px-2.5 text-callout text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 [&.active]:border-border [&.active]:bg-surface-2 [&.active]:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
                    )}
                    activeOptions={{ includeSearch: true }}
                    aria-current={id === active.id ? "page" : undefined}
                  >
                    <Icon aria-hidden="true" />
                    {label}
                  </Link>
                </li>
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
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <Active />
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}
