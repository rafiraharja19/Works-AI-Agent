import { createFileRoute } from "@tanstack/react-router";
import { MemoryPage } from "@/components/knowledge/memory-page";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/memory/")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { section?: "suggested" } => (search.section === "suggested" ? { section: "suggested" } : {}),
  component: MemoryRoute,
});

function MemoryRoute() {
  return <MemoryPage section={Route.useSearch().section} />;
}
