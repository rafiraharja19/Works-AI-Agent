import { createFileRoute } from "@tanstack/react-router";
import { RouteError } from "@/components/route-pages";
import { TaskDetailPage } from "@/components/tasks/task-detail-page";

export const Route = createFileRoute("/tasks/$kind/$id")({
  errorComponent: RouteError,
  component: TaskDetailRoute,
});

function TaskDetailRoute() {
  const { kind, id } = Route.useParams();
  // key: pindah antar rincian tidak mewarisi isi form sebelumnya.
  return <TaskDetailPage key={`${kind}:${id}`} kind={kind} id={id} />;
}
