import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { RouteError } from "@/components/route-pages";
import { AppToolbar } from "@/components/app-toolbar";
import { PageShell } from "@/components/page-shell";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SkillsTab, SkillsWaiting } from "@/components/knowledge/skills-tab";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { useSkillsToolsCounts } from "@/components/knowledge/tab-counts";

const TABS = [
  { id: "installed", label: "Installed" },
  { id: "catalog", label: "Catalog" },
  { id: "waiting", label: "Waiting" },
  { id: "sources", label: "Sources" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/skills-tools")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: TabId; item?: string } => ({
    tab: TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId) : "installed",
    // Id item katalog yang disorot sekejap (Connect GitHub di kartu Environment); hanya dipakai tab Catalog.
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  component: SkillsToolsPage,
});

function SkillsToolsPage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/skills-tools" });
  const [query, setQuery] = useState("");
  const counts = useSkillsToolsCounts();
  const countOf = (id: TabId) => (id === "installed" ? counts.installed : id === "waiting" ? counts.waiting : 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar
        title="Skills & tools"
        tabs={
          <SegmentedControl
            label="Skills and tools sections"
            value={tab}
            options={TABS.map(({ id, label }) => ({ value: id, label: countOf(id) > 0 ? `${label} · ${countOf(id)}` : label }))}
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
        ) : tab === "waiting" ? (
          <>
            <SkillsWaiting />
            <CatalogTab view="waiting" />
          </>
        ) : (
          <CatalogTab view={tab} />
        )}
      </PageShell>
    </div>
  );
}
