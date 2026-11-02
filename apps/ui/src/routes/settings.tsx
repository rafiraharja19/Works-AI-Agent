import type { ComponentType } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Activity, BarChart3, Bot, Code2, Database, Globe, FolderLock, KeyRound, Monitor, Palette, Puzzle, ShieldCheck, Smartphone, User, Users, type LucideIcon } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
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
  // Pane "Desktop" dan "Remote" hanya ada di aplikasi desktop (jembatan Electron).
  const panes = PANES.filter((pane) => !("desktopOnly" in pane && pane.desktopOnly) || desktopAvailable());
  const active = panes.find((pane) => pane.id === section) ?? panes[0];
  const Active = active.component;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar title="Settings" />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Gaya System Settings: daftar pane di kiri; di layar sempit menjadi baris yang bisa digulir mendatar. */}
        <nav aria-label="Settings panes" className="shrink-0 overflow-x-auto border-b border-border p-2 md:w-56 md:overflow-y-auto md:border-b-0 md:border-r">
          <ul className="flex gap-1 md:flex-col">
            {panes.map(({ id, label, icon: Icon }) => (
              <li key={id} className="shrink-0">
                <Link
                  to="/settings"
                  search={{ section: id }}
                  replace
                  className={cn(
                    "flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1 text-body text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&.active]:bg-surface-2 [&.active]:font-semibold [&.active]:text-foreground [&_svg]:icon-md [&_svg]:shrink-0",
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
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-3 py-4 sm:px-4 sm:py-6">
            <Active />
          </div>
        </div>
      </div>
    </div>
  );
}
