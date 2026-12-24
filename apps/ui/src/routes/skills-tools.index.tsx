import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppToolbar } from "@/components/app-toolbar";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { SkillsTab } from "@/components/knowledge/skills-tab";
import { useSkillsToolsCounts } from "@/components/knowledge/tab-counts";
import { WaitingTab } from "@/components/knowledge/waiting-tab";
import { PageShell } from "@/components/page-shell";
import { RouteError } from "@/components/route-pages";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { SegmentedControl } from "@/components/ui/segmented-control";

const VIEWS = [
  { id: "installed", label: "Installed" },
  { id: "catalog", label: "Catalog" },
  { id: "waiting", label: "Waiting" },
  { id: "sources", label: "Sources" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

export const Route = createFileRoute("/skills-tools/")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: ViewId; item?: string } => ({
    tab: VIEWS.some((view) => view.id === search.tab) ? (search.tab as ViewId) : "installed",
    // Id item katalog yang disorot sekejap (Connect GitHub di kartu Environment); hanya dipakai tampilan Catalog.
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  component: SkillsToolsPage,
});

function SkillsToolsPage() {
  const view = Route.useSearch().tab;
  const navigate = useNavigate({ from: "/skills-tools/" });
  const [query, setQuery] = useState("");
  const counts = useSkillsToolsCounts();
  const countOf = (id: ViewId) => (id === "installed" ? counts.installed : id === "waiting" ? counts.waiting : 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar title="Skills & tools" />
      <PageShell>
        <SegmentedControl
          label="Skills and tools sections"
          value={view}
          options={VIEWS.map(({ id, label }) => ({ value: id, label: countOf(id) > 0 ? `${label} · ${countOf(id)}` : label }))}
          onChange={(id) => void navigate({ search: { tab: id }, replace: true })}
          variant="pane"
          className="page-scale mb-3 min-w-max"
        />
        {view === "installed" ? (
          <>
            <ListToolbar query={query} onQueryChange={setQuery} searchLabel="Search skills and tools" className="mb-3" />
            <SkillsTab query={query} />
          </>
        ) : view === "waiting" ? (
          <WaitingTab />
        ) : (
          <CatalogTab view={view} />
        )}
      </PageShell>
    </div>
  );
}
