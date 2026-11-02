import { useQuery } from "@tanstack/react-query";
import { InspectorCard } from "@/components/inspector/session-rail";
import { getConversationModel } from "@/lib/model-command";
import { workModeApi } from "@/lib/work-mode";

const MODE_LABEL = { manual: "Manual", plan: "Plan", auto: "Auto" } as const;

/** Kartu Environment: model dan mode kerja percakapan ini. Hanya baca; mengubahnya lewat composer. */
export function EnvironmentCard({ conversationId }: { conversationId: string | null }) {
  const model = useQuery({ queryKey: ["conversation-model", conversationId], queryFn: () => getConversationModel(conversationId as string), enabled: Boolean(conversationId) });
  const mode = useQuery({ queryKey: ["conversation-mode", conversationId], queryFn: () => workModeApi.get(conversationId as string), enabled: Boolean(conversationId) });
  if (!conversationId || (!model.data && !mode.data)) return null;
  return (
    <InspectorCard title="Environment">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-footnote">
        {model.data ? (
          <>
            <dt className="text-muted-foreground">Model</dt>
            <dd className="min-w-0 truncate text-right text-foreground">{model.data.model ?? "Auto"}</dd>
          </>
        ) : null}
        {mode.data ? (
          <>
            <dt className="text-muted-foreground">Mode</dt>
            <dd className="text-right text-foreground">{MODE_LABEL[mode.data.mode]}</dd>
          </>
        ) : null}
      </dl>
    </InspectorCard>
  );
}
