import { Cpu, Folder, Laptop, Radio, Settings } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ProviderLogo } from "@/components/provider-logo";
import { IconButton } from "@/components/icon-button";
import { GitRow } from "@/components/inspector/git-row";
import { InspectorCard, RailRow } from "@/components/inspector/session-rail";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { apiJson, grantFolder, isRemoteBrowser } from "@/lib/api";
import { getConversationModel } from "@/lib/model-command";
import { notify } from "@/lib/notify";

const parentPath = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\u005c")));
const baseName = (path: string) => path.split(/[/\u005c]/).filter(Boolean).at(-1) ?? path;

/**
 * Kartu Environment (6.1, mockup `sidebar` kartu `.op`): model · provider, folder kerja + Change…, Remote control, ikon Settings.
 * Mode kerja tidak ditampilkan di sini (sumber tunggal: query `["work-mode"]`, diubah lewat composer).
 */
export function EnvironmentCard({ conversationId, pending = false }: { conversationId: string | null; pending?: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const enabled = Boolean(conversationId);
  const model = useQuery({ queryKey: ["conversation-model", conversationId], queryFn: () => getConversationModel(conversationId as string), enabled });
  const folderUrl = `/api/conversations/${encodeURIComponent(conversationId ?? "")}/work-folder`;
  const folder = useQuery({ queryKey: ["work-folder", conversationId], queryFn: () => apiJson<{ work_folder: string | null }>(folderUrl), enabled, retry: false }).data?.work_folder ?? null;
  const remoteVisible = !isRemoteBrowser();
  const remote = useQuery({ queryKey: ["remote"], queryFn: () => apiJson<{ enabled: boolean; hostname: string | null }>("/api/remote"), enabled: remoteVisible, retry: false }).data;
  const pickFolder = typeof window === "undefined" ? undefined : window.works?.desktop?.pickFolder;

  const change = useMutation({
    mutationFn: async () => {
      const picked = await pickFolder!(folder ?? undefined);
      if (!picked) return false;
      return grantFolder({ kind: "work", path: picked, conversationId: conversationId! });
    },
    onSuccess: async (changed) => {
      if (!changed) return;
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["work-folder", conversationId] }), queryClient.invalidateQueries({ queryKey: ["git", conversationId] })]);
    },
    onError: (error) => notify.error("Could not change the folder.", { cause: error }),
  });
  const toggleRemote = useMutation({
    mutationFn: (value: boolean) => apiJson("/api/remote", { method: "PUT", json: { remote_enabled: value } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["remote"] }),
    onError: (error) => notify.error("Could not change remote control.", { cause: error }),
  });

  if (!conversationId || !model.data) return null;
  const provider = model.data.available.find((item) => item.id === model.data.model)?.provider_id;
  return (
    <InspectorCard
      title="Environment"
      icon={Laptop}
      summary={model.data.model ?? "Auto"}
      action={
        <IconButton label="Open settings" size={28} onClick={() => void navigate({ to: "/settings", search: { section: "models" } })}>
          <Settings aria-hidden="true" />
        </IconButton>
      }
    >
      <div className="space-y-px">
        <RailRow icon={Cpu}>
          <span className="min-w-0 truncate text-foreground">{model.data.model ?? "Auto"}</span>
          {provider && provider.toLowerCase() !== (model.data.model ?? "Auto").toLowerCase() ? <span className="inline-flex shrink-0 items-center gap-1">· <ProviderLogo providerId={provider} />{provider}</span> : null}
        </RailRow>
        {folder ? (
          <RailRow icon={Folder} className="group -mx-1.5 rounded-control px-1.5 hover:bg-surface focus-within:bg-surface">
            <span className="max-w-[60%] shrink-0 truncate text-foreground" title={folder}>
              {baseName(folder)}
            </span>
            <span className="min-w-0 truncate">{parentPath(folder)}</span>
            {pickFolder ? (
              <Button
                variant="plain"
                size={24}
                className="ml-auto h-6 shrink-0 px-1.5 text-accent-link opacity-0 hover:bg-transparent group-hover:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none"
                disabled={change.isPending}
                onClick={() => change.mutate()}
              >
                Change…
              </Button>
            ) : null}
          </RailRow>
        ) : null}
        {folder ? <GitRow conversationId={conversationId} pending={pending} folder={folder} /> : null}
        {remote ? (
          <RailRow icon={Radio}>
            <span className="text-foreground">Remote control</span>
            <Switch
              size="sm"
              className="ml-auto"
              aria-label="Remote control"
              checked={remote.enabled}
              disabled={toggleRemote.isPending || (!remote.enabled && !remote.hostname)}
              title={!remote.enabled && !remote.hostname ? "Set a host name in Settings › Remote first" : undefined}
              onCheckedChange={(value) => toggleRemote.mutate(value)}
            />
          </RailRow>
        ) : null}
      </div>
    </InspectorCard>
  );
}
