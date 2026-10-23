import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { AccessSection } from "@/components/settings/access-section";
import { DataSection } from "@/components/settings/data-section";
import { DiagnosticsSection } from "@/components/settings/diagnostics-section";
import { DesktopSection, desktopAvailable } from "@/components/settings/desktop-section";
import { KeysSection } from "@/components/settings/keys-section";
import { PluginsSection } from "@/components/settings/plugins-section";
import { ProvidersSection } from "@/components/settings/providers-section";
import { RemoteSection } from "@/components/settings/remote-section";
import { SubagentsSection } from "@/components/settings/subagents-section";
import { AppToolbar } from "@/components/app-toolbar";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "appearance", label: "Appearance", component: AppearanceSection },
  { id: "models", label: "Models", component: ProvidersSection },
  { id: "keys", label: "API keys", component: KeysSection },
  { id: "access", label: "Folders & MCP", component: AccessSection },
  { id: "subagents", label: "Subagents", component: SubagentsSection },
  { id: "plugins", label: "Plugins", component: PluginsSection },
  { id: "data", label: "Budget & backups", component: DataSection },
  { id: "desktop", label: "Desktop", component: DesktopSection },
  { id: "remote", label: "Remote", component: RemoteSection },
  { id: "diagnostics", label: "Diagnostics", component: DiagnosticsSection },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { section: SectionId } => ({
    section: SECTIONS.some((section) => section.id === search.section) ? (search.section as SectionId) : "models",
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { section } = Route.useSearch();
  const navigate = useNavigate({ from: "/settings" });
  // Tab "Desktop" dan "Remote" hanya ada di aplikasi desktop (jembatan Electron).
  const sections = SECTIONS.filter((item) => (item.id !== "desktop" && item.id !== "remote") || desktopAvailable());
  const active = sections.find((item) => item.id === section) ?? sections[0];
  const Active = active.component;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar title="Settings" />
      <nav aria-label="Settings sections" className="shrink-0 overflow-x-auto border-b border-border px-2 sm:px-4">
        <ul className="flex min-w-max gap-1">
          {sections.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={item.id === active.id ? "page" : undefined}
                onClick={() => void navigate({ search: { section: item.id }, replace: true })}
                className={cn(
                  "min-h-11 border-b-2 px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  item.id === active.id ? "border-accent font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-3 py-4 sm:px-4 sm:py-6">
          <Active />
        </div>
      </div>
    </div>
  );
}
