import { createFileRoute, redirect } from "@tanstack/react-router";
import { RouteError } from "@/components/route-pages";

const VIEWS = ["installed", "catalog", "waiting", "sources"] as const;
type ViewId = (typeof VIEWS)[number];

// Rute lama (KT-10): Skills & tools kini sub-tab di halaman Knowledge. Tautan lama tetap bekerja lewat pengalihan ini.
export const Route = createFileRoute("/skills-tools")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: ViewId; item?: string } => ({
    tab: VIEWS.some((view) => view === search.tab) ? (search.tab as ViewId) : "installed",
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/knowledge", search: { tab: "skills", view: search.tab, ...(search.item ? { item: search.item } : {}) }, replace: true });
  },
});
