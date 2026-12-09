import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FeaturedCardArtifactData = {
  title: string;
  subtitle?: string;
  url?: string;
  description: string;
};

function isFeaturedCardArtifact(
  artifact: Record<string, unknown>,
): artifact is FeaturedCardArtifactData {
  return typeof artifact.title === "string" && typeof artifact.description === "string";
}

export function ChatArtifactFeaturedCard({ artifact }: { artifact: Record<string, unknown> }) {
  if (!isFeaturedCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  return (
    // Menempel tepi kartu: batalkan padding bingkai ChatBlock, tiap bagian memberi padding sendiri.
    <div className="in-data-chat-block-body:-mx-(--card-pad-x) in-data-chat-block-body:-my-(--card-pad-y)">
      <div className="px-(--card-pad-x) py-(--card-pad-y)">
        {artifact.subtitle && <p className="text-footnote text-muted-foreground">{artifact.subtitle}</p>}
        <p className={cn("text-body text-foreground", artifact.subtitle && "mt-1")}>{artifact.description}</p>
      </div>
      {artifact.url && (
        <div className="flex border-t-[0.5px] border-border px-(--card-pad-x) py-(--card-pad-y)">
          <Button asChild variant="secondary" size={24}>
            <a href={artifact.url} target="_blank" rel="noopener noreferrer">
              Visit
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
