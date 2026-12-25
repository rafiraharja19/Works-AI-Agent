import { createFileRoute } from "@tanstack/react-router";
import { RouteError } from "@/components/route-pages";
import { ActivityTab } from "@/components/tasks/activity-tab";

export const Route = createFileRoute("/tasks/activity")({
  errorComponent: RouteError,
  component: ActivityTab,
});
