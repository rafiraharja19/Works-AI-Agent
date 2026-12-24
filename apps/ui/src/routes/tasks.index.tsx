import { createFileRoute, redirect } from "@tanstack/react-router";
import { RouteError } from "@/components/route-pages";
import { TASK_SECTIONS, TasksList, type TaskSection } from "@/components/tasks/tasks-list";

// `tab` hanya alamat lama (halaman bertab): dibaca sekali oleh beforeLoad lalu dibuang dari URL.
type Search = { section?: TaskSection; tab?: string };

export const Route = createFileRoute("/tasks/")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(TASK_SECTIONS.includes(search.section as TaskSection) ? { section: search.section as TaskSection } : {}),
    ...(typeof search.tab === "string" ? { tab: search.tab } : {}),
  }),
  beforeLoad: ({ search: { tab } }) => {
    if (tab === undefined) return;
    // "notifications" = tautan lama (KT-2).
    if (tab === "notifications") throw redirect({ to: "/inbox", replace: true });
    if (tab === "activity") throw redirect({ to: "/tasks/activity", replace: true });
    if (tab === "audit") throw redirect({ to: "/tasks/audit", replace: true });
    throw redirect({ to: "/tasks", search: TASK_SECTIONS.includes(tab as TaskSection) ? { section: tab as TaskSection } : {}, replace: true });
  },
  component: TasksPage,
});

function TasksPage() {
  return <TasksList section={Route.useSearch().section} />;
}
