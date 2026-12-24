import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { SkillsToolsShell } from "@/components/knowledge/skills-tools-shell";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/skills-tools/catalog/sources")({
  errorComponent: RouteError,
  component: CatalogSourcesPage,
});

function CatalogSourcesPage() {
  const navigate = useNavigate();
  return (
    <SkillsToolsShell title="Catalog sources" parent={{ label: "Catalog", onClick: () => void navigate({ to: "/skills-tools/catalog" }) }}>
      <CatalogTab view="sources" />
    </SkillsToolsShell>
  );
}
