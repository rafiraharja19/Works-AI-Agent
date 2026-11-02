import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Folder, Monitor, Radio } from "lucide-react";
import { toast } from "sonner";
import { InspectorCard } from "@/components/inspector/session-rail";
import { Switch } from "@/components/ui/switch";
import { apiJson } from "@/lib/api";
import { getConversationModel } from "@/lib/model-command";
import { foldersApi } from "@/lib/settings-api";
import { workModeApi } from "@/lib/work-mode";

const MODE_LABEL = { manual: "Manual", plan: "Plan", auto: "Auto" } as const;

type RemoteStatus = { enabled: boolean; hostname: string };

const folderName = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;

/** Kartu Environment (mockup `sidebar`): model dan mode percakapan, folder kerja, dan saklar Remote control. Terbuka bawaan. */
export function EnvironmentCard({ conversationId }: { conversationId: string | null }) {
  const client = useQueryClient();
  const model = useQuery({ queryKey: ["conversation-model", conversationId], queryFn: () => getConversationModel(conversationId as string), enabled: Boolean(conversationId) });
  const mode = useQuery({ queryKey: ["conversation-mode", conversationId], queryFn: () => workModeApi.get(conversationId as string), enabled: Boolean(conversationId) });
  const folders = useQuery({ queryKey: ["allowed-folders"], queryFn: foldersApi.list });
  const remote = useQuery({ queryKey: ["remote"], queryFn: () => apiJson<RemoteStatus>("/api/remote") });
  const toggleRemote = useMutation({
    mutationFn: (enabled: boolean) => apiJson<RemoteStatus>("/api/remote", { method: "PUT", json: { remote_hostname: remote.data?.hostname ?? "", remote_enabled: enabled } }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["remote"] }),
    onError: () => toast.error("Could not change remote control."),
  });
  const folder = folders.data?.[0];
  if (!model.data && !mode.data && !folder && !remote.data) return null;
  return (
    <InspectorCard title="Environment" icon={Monitor} defaultOpen summary={model.data ? (model.data.model ?? "Auto") : undefined}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-footnote">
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
        {folder ? (
          <>
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <Folder className="icon-sm" aria-hidden="true" />
              Folder
            </dt>
            <dd className="min-w-0 truncate text-right text-foreground" title={folder.path}>
              {folderName(folder.path)}
              {(folders.data?.length ?? 0) > 1 ? <span className="text-muted-foreground"> +{(folders.data?.length ?? 1) - 1}</span> : null}
            </dd>
          </>
        ) : null}
        {remote.data ? (
          <>
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <Radio className="icon-sm" aria-hidden="true" />
              Remote control
            </dt>
            <dd className="flex justify-end">
              <Switch
                aria-label="Remote control"
                checked={remote.data.enabled}
                disabled={toggleRemote.isPending || (!remote.data.enabled && !remote.data.hostname)}
                title={!remote.data.enabled && !remote.data.hostname ? "Set a host name in Settings › Remote first" : undefined}
                onCheckedChange={(value) => toggleRemote.mutate(value)}
              />
            </dd>
          </>
        ) : null}
      </dl>
    </InspectorCard>
  );
}
