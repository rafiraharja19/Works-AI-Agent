import { RouteError } from "@/components/route-pages";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ActivityTab } from "@/components/tasks/activity-tab";
import { JobsTab } from "@/components/tasks/jobs-tab";
import { AuditTab, NotificationsTab } from "@/components/tasks/log-tabs";
import { RemindersTab } from "@/components/tasks/reminders-tab";
import { WorkflowsTab } from "@/components/tasks/workflows-tab";
import { PageShell } from "@/components/page-shell";
import { AppToolbar } from "@/components/app-toolbar";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { SegmentedControl } from "@/components/ui/segmented-control";

const TABS = [
  { id: "scheduled", label: "Scheduled", component: JobsTab },
  { id: "reminders", label: "Reminders", component: RemindersTab },
  { id: "workflows", label: "Workflows", component: WorkflowsTab },
  { id: "activity", label: "Activity", component: ActivityTab },
  { id: "notifications", label: "Notifications", component: NotificationsTab },
  { id: "audit", label: "Audit log", component: AuditTab },
] as const;

type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/tasks")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: TabId } => ({
    tab: TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId) : "scheduled",
  }),
  component: TasksPage,
});

function TasksPage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/tasks" });
  // Audit log hanya di Developer mode (mockup L0.3); tab=audit tanpa itu jatuh ke Scheduled.
  const devMode = useDeveloperMode();
  const tabs = TABS.filter((item) => item.id !== "audit" || devMode);
  const active = tabs.find((item) => item.id === tab) ?? tabs[0];
  const Active = active.component;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar
        title="Tasks"
        tabs={
          <SegmentedControl
            label="Task sections"
            value={active.id}
            options={tabs.map(({ id, label }) => ({ value: id, label }))}
            onChange={(id) => void navigate({ search: { tab: id }, replace: true })}
            variant="pane"
            className="page-scale min-w-max"
          />
        }
      />
      <PageShell>
        <Active />
      </PageShell>
    </div>
  );
}
