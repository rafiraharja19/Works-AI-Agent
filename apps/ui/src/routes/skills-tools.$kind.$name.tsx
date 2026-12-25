import { createFileRoute } from "@tanstack/react-router";
import { SkillsToolsDetail } from "@/components/knowledge/skills-tools-detail";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/skills-tools/$kind/$name")({
  errorComponent: RouteError,
  component: DetailRoute,
});

function DetailRoute() {
  const { kind, name } = Route.useParams();
  return <SkillsToolsDetail kind={kind} name={name} />;
}
