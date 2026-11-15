import { RouteError } from "@/components/route-pages";
import { createFileRoute } from "@tanstack/react-router";
import { InboxPage } from "@/components/inbox-page";

export const Route = createFileRoute("/inbox")({ errorComponent: RouteError, component: InboxPage });
