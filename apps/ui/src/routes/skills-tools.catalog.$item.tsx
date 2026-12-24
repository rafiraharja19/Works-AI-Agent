import { createFileRoute } from "@tanstack/react-router";
import { CatalogPage } from "@/components/knowledge/skills-tools-catalog";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/skills-tools/catalog/$item")({
  errorComponent: RouteError,
  component: CatalogItemPage,
});

function CatalogItemPage() {
  return <CatalogPage item={Route.useParams().item} />;
}
