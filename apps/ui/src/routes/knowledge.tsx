import { useState } from "react";
import { RouteError } from "@/components/route-pages";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { MemoryTab } from "@/components/knowledge/memory-tab";
import { SkillsTab } from "@/components/knowledge/skills-tab";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { WaitingTab } from "@/components/knowledge/waiting-tab";
import { useSkillsToolsCounts } from "@/components/knowledge/tab-counts";
import { PageShell } from "@/components/page-shell";
import { AppToolbar } from "@/components/app-toolbar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { SegmentedControl } from "@/components/ui/segmented-control";

const SECTIONS = [
  { id: "memory", label: "Memory" },
  { id: "skills", label: "Skills & tools" },
] as const;

const VIEWS = [
  { id: "installed", label: "Installed" },
  { id: "catalog", label: "Catalog" },
  { id: "waiting", label: "Waiting" },
  { id: "sources", label: "Sources" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];
type ViewId = (typeof VIEWS)[number]["id"];

export const Route = createFileRoute("/knowledge")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: SectionId | "catalog"; view?: ViewId; item?: string } => ({
    // "catalog" = tautan lama (/knowledge?tab=catalog); dialihkan ke tab=skills&view=catalog (beforeLoad).
    tab: search.tab === "catalog" || SECTIONS.some((section) => section.id === search.tab) ? (search.tab as SectionId | "catalog") : "memory",
    ...(VIEWS.some((view) => view.id === search.view) ? { view: search.view as ViewId } : {}),
    // Id item katalog yang disorot sekejap (Connect GitHub di kartu Environment); hanya dipakai tampilan Catalog.
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  beforeLoad: ({ search }) => {
    if (search.tab === "catalog") throw redirect({ to: "/knowledge", search: { tab: "skills", view: "catalog", ...(search.item ? { item: search.item } : {}) }, replace: true });
  },
  component: KnowledgePage,
});

function SkillsToolsView({ view }: { view: ViewId }) {
  const navigate = useNavigate({ from: "/knowledge" });
  const [query, setQuery] = useState("");
  const counts = useSkillsToolsCounts();
  const countOf = (id: ViewId) => (id === "installed" ? counts.installed : id === "waiting" ? counts.waiting : 0);

  return (
    <>
      <SegmentedControl
        label="Skills and tools sections"
        value={view}
        options={VIEWS.map(({ id, label }) => ({ value: id, label: countOf(id) > 0 ? `${label} · ${countOf(id)}` : label }))}
        onChange={(id) => void navigate({ search: { tab: "skills", view: id }, replace: true })}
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
    </>
  );
}

function KnowledgePage() {
  const { tab, view } = Route.useSearch();
  const navigate = useNavigate({ from: "/knowledge" });
  const section: SectionId = tab === "skills" ? "skills" : "memory";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar
        title="Knowledge"
        tabs={
          <SegmentedControl
            label="Knowledge sections"
            value={section}
            options={SECTIONS.map(({ id, label }) => ({ value: id, label }))}
            onChange={(id) => void navigate({ search: { tab: id }, replace: true })}
            variant="pane"
            className="page-scale min-w-max"
          />
        }
      />
      <PageShell>{section === "skills" ? <SkillsToolsView view={view ?? "installed"} /> : <MemoryTab />}</PageShell>
    </div>
  );
}
