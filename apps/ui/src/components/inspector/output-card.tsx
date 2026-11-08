import { useQuery } from "@tanstack/react-query";
import { FileOutput, FileText } from "lucide-react";
import { ChatFileResult } from "@/components/chat-file-result";
import type { ArtifactEntry } from "@/components/chat-artifact-panel";
import { InspectorCard } from "@/components/inspector/session-rail";
import { checkpointsApi } from "@/lib/checkpoints-api";

/** Berkas buatan agen = artifact yang punya `storage_path` di `ai-generated/` (gambar, audio). Sumber yang sama dengan `FilesCard`, yang tidak lagi menampilkannya. */
export function isOutputFile(entry: ArtifactEntry): boolean {
  const path = entry.artifact.storage_path;
  return typeof path === "string" && path.startsWith("ai-generated/");
}

const baseName = (path: string) => path.split(/[\\/]/).at(-1) || path;

/** Kartu Output di Session rail (N14b-60): gambar/audio buatan agen, plus berkas baru (`existed=false`) dari checkpoint percakapan ini. Tersembunyi bila kosong. Tanpa tombol buka (ditunda ke 14b.20). */
export function OutputCard({ entries, conversationId = null }: { entries: ArtifactEntry[]; conversationId?: string | null }) {
  // Kunci dan fungsi sama dengan `ChatFileChanges`, jadi cache dibagi dan tidak ada request baru.
  const turns = useQuery({ queryKey: ["checkpoints", conversationId], queryFn: () => checkpointsApi.list(conversationId as string), enabled: Boolean(conversationId) }).data;
  const media = entries.filter(isOutputFile);
  const created = [...new Set((turns ?? []).flatMap((turn) => turn.files).filter((file) => !file.existed).map((file) => file.path))];
  const count = media.length + created.length;
  if (count === 0) return null;
  return (
    <InspectorCard title="Output" icon={FileOutput} summary={String(count)}>
      <div className="space-y-2">
        {media.map((entry) => {
          const storagePath = entry.artifact.storage_path as string;
          return <ChatFileResult key={entry.id} className="max-w-none" fileId={entry.id} storagePath={storagePath} name={storagePath.split("/").pop() ?? storagePath} />;
        })}
        {created.map((path) => (
          <div key={path} title={path} className="flex min-w-0 items-center gap-2 text-footnote text-foreground">
            <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{baseName(path)}</span>
          </div>
        ))}
      </div>
    </InspectorCard>
  );
}
