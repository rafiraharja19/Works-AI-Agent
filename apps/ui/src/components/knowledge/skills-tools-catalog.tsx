import { useNavigate } from "@tanstack/react-router";
import { PaneCard, Row } from "@/components/kit";
import { CatalogItemDetail, CatalogTab } from "@/components/knowledge/catalog-tab";
import { SkillsToolsShell } from "@/components/knowledge/skills-tools-shell";

export function CatalogPage() {
  const navigate = useNavigate();
  return (
    <SkillsToolsShell title="Catalog">
      <CatalogTab view="catalog" />
      <PaneCard>
        <Row label="Catalog sources" description="Your manifest folder, auto-approve, and importing from a repository." onClick={() => void navigate({ to: "/skills-tools/catalog/sources" })} />
      </PaneCard>
    </SkillsToolsShell>
  );
}

/** Satu butir Catalog; juga tujuan tautan "Connect GitHub" di kartu Environment. */
export function CatalogItemPage({ item }: { item: string }) {
  const navigate = useNavigate();
  return (
    <SkillsToolsShell title={item} parent={{ label: "Catalog", onClick: () => void navigate({ to: "/skills-tools/catalog" }) }}>
      <CatalogItemDetail key={item} id={item} />
    </SkillsToolsShell>
  );
}
