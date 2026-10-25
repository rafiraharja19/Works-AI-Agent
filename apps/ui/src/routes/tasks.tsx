import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ActivityTab } from "@/components/tasks/activity-tab";
import { JobsTab } from "@/components/tasks/jobs-tab";
import { AuditTab, NotificationsTab } from "@/components/tasks/log-tabs";
import { RemindersTab } from "@/components/tasks/reminders-tab";
import { WorkflowsTab } from "@/components/tasks/workflows-tab";
import { AppToolbar } from "@/components/app-toolbar";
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
  validateSearch: (search: Record<string, unknown>): { tab: TabId } => ({
    tab: TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId) : "scheduled",
  }),
  component: TasksPage,
});

function TasksPage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/tasks" });
  const active = TABS.find((item) => item.id === tab) ?? TABS[0];
  const Active = active.component;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppToolbar
        title="Tasks"
        tabs={
          <SegmentedControl
            label="Task sections"
            value={active.id}
            options={TABS.map(({ id, label }) => ({ value: id, label }))}
            onChange={(id) => void navigate({ search: { tab: id }, replace: true })}
            className="min-w-max"
          />
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-3 py-4 sm:px-4 sm:py-6">
          <Active />
        </div>
      </div>
    </div>
  );
}
