import { useNavigate } from "@tanstack/react-router";
import { PaneCard, Row } from "@/components/kit";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { SkillsToolsShell } from "@/components/knowledge/skills-tools-shell";

/** Halaman Catalog; `item` menyorot satu baris (tautan "Connect GitHub" di kartu Environment). */
export function CatalogPage({ item }: { item?: string }) {
  const navigate = useNavigate();
  return (
    <SkillsToolsShell title="Catalog">
      <CatalogTab view="catalog" highlight={item} />
      <PaneCard>
        <Row label="Catalog sources" description="Your manifest folder, auto-approve, and importing from a repository." onClick={() => void navigate({ to: "/skills-tools/catalog/sources" })} />
      </PaneCard>
    </SkillsToolsShell>
  );
}
