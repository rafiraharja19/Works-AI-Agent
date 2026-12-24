import { createFileRoute, redirect } from "@tanstack/react-router";
import { RouteError } from "@/components/route-pages";
import { readDevMode } from "@/components/settings/diagnostics-section";
import { AuditTab } from "@/components/tasks/log-tabs";
import { TasksShell } from "@/components/tasks/task-detail-page";

export const Route = createFileRoute("/tasks/audit")({
  errorComponent: RouteError,
  // Audit log hanya di Developer mode (mockup L0.3).
  beforeLoad: () => {
    if (!readDevMode()) throw redirect({ to: "/tasks", replace: true });
  },
  component: () => (
    <TasksShell title="Audit log">
      <AuditTab />
    </TasksShell>
  ),
});
