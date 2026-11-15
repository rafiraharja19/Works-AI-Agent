import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Download, Hourglass, Link2 } from "lucide-react";
import { RouteError } from "@/components/route-pages";
import { AppToolbar } from "@/components/app-toolbar";
import { PageShell } from "@/components/page-shell";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EmptyState } from "@/components/ui/empty-state";
import { SkillsTab } from "@/components/knowledge/skills-tab";

const TABS = [
  { id: "installed", label: "Installed" },
  { id: "catalog", label: "Catalog" },
  { id: "waiting", label: "Waiting" },
  { id: "sources", label: "Sources" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/skills-tools")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: TabId } => ({
    tab: TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId) : "installed",
  }),
  component: SkillsToolsPage,
});

// Kerangka L4.4a: tab selain Installed diisi di L4.4b.
const EMPTY_ICON = { catalog: Download, waiting: Hourglass, sources: Link2 } as const;

function SkillsToolsPage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/skills-tools" });
  const [query, setQuery] = useState("");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar
        title="Skills & tools"
        tabs={
          <SegmentedControl
            label="Skills and tools sections"
            value={tab}
            options={TABS.map(({ id, label }) => ({ value: id, label }))}
            onChange={(id) => void navigate({ search: { tab: id }, replace: true })}
            variant="pane"
            className="page-scale min-w-max"
          />
        }
      />
      <PageShell>
        {tab === "installed" ? (
          <>
            <ListToolbar query={query} onQueryChange={setQuery} searchLabel="Search skills and tools" className="mb-3" />
            <SkillsTab query={query} />
          </>
        ) : (
          <EmptyState icon={EMPTY_ICON[tab]}>{null}</EmptyState>
        )}
      </PageShell>
    </div>
  );
}
