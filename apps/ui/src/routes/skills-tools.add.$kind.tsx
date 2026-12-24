import { createFileRoute } from "@tanstack/react-router";
import { SkillsToolsAdd } from "@/components/knowledge/skills-tools-add";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/skills-tools/add/$kind")({
  errorComponent: RouteError,
  component: AddRoute,
});

function AddRoute() {
  return <SkillsToolsAdd kind={Route.useParams().kind} />;
}
