import { RouteError } from "@/components/route-pages";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { MemoryTab } from "@/components/knowledge/memory-tab";
import { SearchTab } from "@/components/knowledge/search-tab";
import { PageShell } from "@/components/page-shell";
import { AppToolbar } from "@/components/app-toolbar";
import { SegmentedControl } from "@/components/ui/segmented-control";

const TABS = [
  { id: "memory", label: "Memory", component: MemoryTab },
  { id: "search", label: "Search", component: SearchTab },
] as const;

type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/knowledge")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: TabId | "skills" | "catalog"; item?: string } => ({
    // "skills" = tautan lama; dialihkan ke halaman Skills & tools (beforeLoad).
    tab: search.tab === "skills" || search.tab === "catalog" || TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId | "skills" | "catalog") : "memory",
    // Id item katalog yang disorot sekejap (Connect GitHub di kartu Environment); hanya dipakai tab Catalog.
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  beforeLoad: ({ search }) => {
    if (search.tab === "skills") throw redirect({ to: "/skills-tools", search: { tab: "installed" }, replace: true });
    if (search.tab === "catalog") throw redirect({ to: "/skills-tools", search: { tab: "catalog", ...(search.item ? { item: search.item } : {}) }, replace: true });
  },
  component: KnowledgePage,
});

function KnowledgePage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/knowledge" });
  const active = TABS.find((item) => item.id === tab) ?? TABS[0];
  const options = [...TABS.map(({ id, label }) => ({ value: id as string, label })), { value: "skills-tools", label: "Skills & tools" }];
  const Active = active.component;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar
        title="Knowledge"
        tabs={
          <SegmentedControl
            label="Knowledge sections"
            value={active.id}
            options={options}
            onChange={(id) => void (id === "skills-tools" ? navigate({ to: "/skills-tools", search: { tab: "installed" } }) : navigate({ search: { tab: id as TabId }, replace: true }))}
            variant="pane"
            className="page-scale min-w-max"
          />
        }
      />
      <PageShell>
        <Active />
      </PageShell>
    </div>
  );
}
