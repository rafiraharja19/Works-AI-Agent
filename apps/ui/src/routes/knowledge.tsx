import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MemoryTab } from "@/components/knowledge/memory-tab";
import { SearchTab } from "@/components/knowledge/search-tab";
import { SkillsTab } from "@/components/knowledge/skills-tab";
import { AppToolbar } from "@/components/app-toolbar";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "memory", label: "Memory", component: MemoryTab },
  { id: "skills", label: "Skills", component: SkillsTab },
  { id: "search", label: "Search", component: SearchTab },
] as const;

type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/knowledge")({
  validateSearch: (search: Record<string, unknown>): { tab: TabId } => ({
    tab: TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId) : "memory",
  }),
  component: KnowledgePage,
});

function KnowledgePage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/knowledge" });
  const active = TABS.find((item) => item.id === tab) ?? TABS[0];
  const Active = active.component;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar title="Knowledge" />
      <nav aria-label="Knowledge sections" className="shrink-0 overflow-x-auto border-b border-border px-2 sm:px-4">
        <ul className="flex min-w-max gap-1">
          {TABS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={item.id === tab ? "page" : undefined}
                onClick={() => void navigate({ search: { tab: item.id }, replace: true })}
                className={cn(
                  "min-h-11 border-b-2 px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  item.id === tab ? "border-accent font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-3 py-4 sm:px-4 sm:py-6">
          <Active />
        </div>
      </div>
    </div>
  );
}
