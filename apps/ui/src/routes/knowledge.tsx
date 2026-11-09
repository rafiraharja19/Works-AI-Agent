import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MemoryTab } from "@/components/knowledge/memory-tab";
import { SearchTab } from "@/components/knowledge/search-tab";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { SkillsTab } from "@/components/knowledge/skills-tab";
import { AppToolbar } from "@/components/app-toolbar";
import { SegmentedControl } from "@/components/ui/segmented-control";

const TABS = [
  { id: "memory", label: "Memory", component: MemoryTab },
  { id: "skills", label: "Skills", component: SkillsTab },
  { id: "catalog", label: "Catalog", component: CatalogTab },
  { id: "search", label: "Search", component: SearchTab },
] as const;

type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/knowledge")({
  validateSearch: (search: Record<string, unknown>): { tab: TabId; item?: string } => ({
    tab: TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId) : "memory",
    // Id item katalog yang disorot sekejap (Connect GitHub di kartu Environment); hanya dipakai tab Catalog.
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  component: KnowledgePage,
});

function KnowledgePage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/knowledge" });
  const active = TABS.find((item) => item.id === tab) ?? TABS[0];
  const Active = active.component;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar
        title="Knowledge"
        tabs={
          <SegmentedControl
            label="Knowledge sections"
            value={active.id}
            options={TABS.map(({ id, label }) => ({ value: id, label }))}
            onChange={(id) => void navigate({ search: { tab: id }, replace: true })}
            className="min-w-max"
          />
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-3 py-4 sm:px-4 sm:py-6">
          <Active />
        </div>
      </div>
    </div>
  );
}
