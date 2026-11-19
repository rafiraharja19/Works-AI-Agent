import { RouteError } from "@/components/route-pages";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { ActivityTab } from "@/components/tasks/activity-tab";
import { JobsTab } from "@/components/tasks/jobs-tab";
import { AuditTab } from "@/components/tasks/log-tabs";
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
  { id: "audit", label: "Audit log", component: AuditTab },
] as const;

type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/tasks")({
  errorComponent: RouteError,
  validateSearch: (search: Record<string, unknown>): { tab: TabId | "notifications" } => ({
    // "notifications" = tautan lama (KT-2); dialihkan ke Inbox (beforeLoad).
    tab: search.tab === "notifications" || TABS.some((tab) => tab.id === search.tab) ? (search.tab as TabId | "notifications") : "scheduled",
  }),
  beforeLoad: ({ search }) => {
    if (search.tab === "notifications") throw redirect({ to: "/inbox", replace: true });
  },
  component: TasksPage,
});

function TasksPage() {
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/tasks" });
  // Audit log hanya di Developer mode (mockup L0.3); tab=audit tanpa itu jatuh ke Scheduled.
  const devMode = useDeveloperMode();
  const tabs = TABS.filter((item) => item.id !== "audit" || devMode);
  const active = tabs.find((item) => item.id === tab) ?? tabs[0];
  // K-06: tab=audit tanpa Developer mode dinormalkan di URL, bukan hanya di tampilan.
  useEffect(() => {
    if (tab !== active.id) void navigate({ search: { tab: active.id }, replace: true });
  }, [tab, active.id, navigate]);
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
        {/* relative: kotak centang sr-only (position:absolute) tidak boleh memakai akar aplikasi sebagai acuan, kalau tidak fokus menggulir `h-dvh overflow-hidden` (bug dialog Notify, 2026-11-18). */}
        <div className="relative">
          <Active />
        </div>
      </PageShell>
    </div>
  );
}
