import { createFileRoute } from "@tanstack/react-router";
import { SkillsToolsReview } from "@/components/knowledge/skills-tools-review";
import { RouteError } from "@/components/route-pages";

export const Route = createFileRoute("/skills-tools/review/$kind/$name")({
  errorComponent: RouteError,
  component: ReviewRoute,
});

function ReviewRoute() {
  const { kind, name } = Route.useParams();
  return <SkillsToolsReview kind={kind} name={name} />;
}
