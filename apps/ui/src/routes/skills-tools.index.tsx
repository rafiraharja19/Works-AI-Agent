import { createFileRoute, redirect } from "@tanstack/react-router";
import type { DetailKind } from "@/components/knowledge/skills-tools-detail";
import { SkillsToolsList } from "@/components/knowledge/skills-tools-list";
import { RouteError } from "@/components/route-pages";

const TYPES: DetailKind[] = ["skill", "plugin", "tool", "connector"];

// `tab` dan `item` hanya alamat lama (halaman bertab): dibaca sekali oleh beforeLoad lalu dibuang dari URL.
type Search = { section?: "waiting"; type?: DetailKind; tab?: string; item?: string };

export const Route = createFileRoute("/skills-tools/")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(search.section === "waiting" ? { section: "waiting" as const } : {}),
    ...(TYPES.includes(search.type as DetailKind) ? { type: search.type as DetailKind } : {}),
    ...(typeof search.tab === "string" ? { tab: search.tab } : {}),
    ...(typeof search.item === "string" && search.item ? { item: search.item } : {}),
  }),
  beforeLoad: ({ search: { tab, item } }) => {
    if (tab === undefined) return;
    if (tab === "catalog" && item) throw redirect({ to: "/skills-tools/catalog/$item", params: { item }, replace: true });
    if (tab === "catalog") throw redirect({ to: "/skills-tools/catalog", replace: true });
    if (tab === "sources") throw redirect({ to: "/skills-tools/catalog/sources", replace: true });
    throw redirect({ to: "/skills-tools", search: tab === "waiting" ? { section: "waiting" } : {}, replace: true });
  },
  component: SkillsToolsPage,
});

function SkillsToolsPage() {
  const { section, type } = Route.useSearch();
  return <SkillsToolsList focusWaiting={section === "waiting"} initialType={type} />;
}
