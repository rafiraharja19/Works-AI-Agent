import { Laptop } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { InspectorCard } from "@/components/inspector/session-rail";
import { getConversationModel } from "@/lib/model-command";

/** Kartu Environment: model percakapan ini. Hanya baca; mode kerja tidak ditampilkan di sini (sumber tunggal: query `["work-mode"]`, diubah lewat composer). */
export function EnvironmentCard({ conversationId }: { conversationId: string | null }) {
  const model = useQuery({ queryKey: ["conversation-model", conversationId], queryFn: () => getConversationModel(conversationId as string), enabled: Boolean(conversationId) });
  if (!conversationId || !model.data) return null;
  return (
    <InspectorCard title="Environment" icon={Laptop}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-footnote">
        <dt className="text-muted-foreground">Model</dt>
        <dd className="min-w-0 truncate text-right text-foreground">{model.data.model ?? "Auto"}</dd>
      </dl>
    </InspectorCard>
  );
}
