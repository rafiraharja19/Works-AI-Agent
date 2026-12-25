import { createFileRoute, redirect } from "@tanstack/react-router";
import { RouteError } from "@/components/route-pages";

const VIEWS = ["installed", "catalog", "waiting", "sources"] as const;
type ViewId = (typeof VIEWS)[number];

// Alamat lama: Knowledge sudah dipecah menjadi Memory dan Skills & tools. Tautan dan bookmark lama tetap bekerja.
export const Route = createFileRoute("/knowledge")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab?: string; view?: ViewId; item?: string } => ({
    ...(typeof search.tab === "string" ? { tab: search.tab } : {}),
    ...(VIEWS.some((view) => view === search.view) ? { view: search.view as ViewId } : {}),
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  beforeLoad: ({ search }) => {
    if (search.tab !== "skills" && search.tab !== "catalog") throw redirect({ to: "/memory", replace: true });
    const tab = search.tab === "catalog" ? "catalog" : (search.view ?? "installed");
    throw redirect({ to: "/skills-tools", search: { tab, ...(search.item ? { item: search.item } : {}) }, replace: true });
  },
});
