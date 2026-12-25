import { createFileRoute } from "@tanstack/react-router";
import { CatalogItemPage } from "@/components/knowledge/skills-tools-catalog";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/skills-tools/catalog/$item")({
  errorComponent: RouteError,
  component: CatalogItemRoute,
});

function CatalogItemRoute() {
  return <CatalogItemPage item={Route.useParams().item} />;
}
