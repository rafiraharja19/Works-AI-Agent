import { ChatFileResult } from "@/components/chat-file-result";
import type { ArtifactEntry } from "@/components/chat-artifact-panel";
import { InspectorCard } from "@/components/inspector/session-rail";

/** Berkas buatan agen = artifact yang punya `storage_path` di `ai-generated/` (gambar, audio). Sumber yang sama dengan `FilesCard`, yang tidak lagi menampilkannya. */
export function isOutputFile(entry: ArtifactEntry): boolean {
  const path = entry.artifact.storage_path;
  return typeof path === "string" && path.startsWith("ai-generated/");
}

/** Kartu Output di Session rail (N14b-60): berkas buatan agen percakapan ini. Tersembunyi bila kosong. */
export function OutputCard({ entries }: { entries: ArtifactEntry[] }) {
  const files = entries.filter(isOutputFile);
  if (files.length === 0) return null;
  return (
    <InspectorCard title="Output" summary={String(files.length)}>
      <div className="space-y-2">
        {files.map((entry) => {
          const storagePath = entry.artifact.storage_path as string;
          return <ChatFileResult key={entry.id} className="max-w-none" fileId={entry.id} storagePath={storagePath} name={storagePath.split("/").pop() ?? storagePath} />;
        })}
      </div>
    </InspectorCard>
  );
}
