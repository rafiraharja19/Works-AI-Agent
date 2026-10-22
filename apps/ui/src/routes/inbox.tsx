import { createFileRoute } from "@tanstack/react-router";
import { InboxPage } from "@/components/inbox-page";

export const Route = createFileRoute("/inbox")({ component: InboxPage });
