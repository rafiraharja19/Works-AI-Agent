import { createFileRoute } from "@tanstack/react-router";
import { MemoryDetailPage } from "@/components/knowledge/memory-detail-page";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/memory/$id")({
  errorComponent: RouteError,
  component: MemoryDetailRoute,
});

function MemoryDetailRoute() {
  return <MemoryDetailPage id={Route.useParams().id} />;
}
