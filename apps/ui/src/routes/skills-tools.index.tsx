import { createFileRoute } from "@tanstack/react-router";
import { AppToolbar } from "@/components/app-toolbar";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { SkillsToolsList } from "@/components/knowledge/skills-tools-list";
import { PageShell } from "@/components/page-shell";
import { RouteError } from "@/components/route-pages";

const VIEWS = ["installed", "catalog", "waiting", "sources"] as const;

type ViewId = (typeof VIEWS)[number];

export const Route = createFileRoute("/skills-tools/")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: ViewId; item?: string } => ({
    tab: VIEWS.includes(search.tab as ViewId) ? (search.tab as ViewId) : "installed",
    // Id item katalog yang disorot sekejap (Connect GitHub di kartu Environment); hanya dipakai tampilan Catalog.
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  component: SkillsToolsPage,
});

function SkillsToolsPage() {
  const view = Route.useSearch().tab;
  if (view === "installed" || view === "waiting") return <SkillsToolsList focusWaiting={view === "waiting"} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar title="Skills & tools" />
      <PageShell>
        <CatalogTab view={view} />
      </PageShell>
    </div>
  );
}
