import { Button } from "@/components/ui/button";

/** Baris kategori di dialog "Import browser data": judul + keterangan, tombol Import… dan (bila ada data) Delete imported. */
export function ImportRow({ title, detail, onImport, onDelete, attr }: { title: string; detail: string; onImport: () => void; onDelete?: () => void; attr: "bookmark" | "history" | "cookie" }) {
  return (
    <div data-import-row={attr} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-callout font-semibold text-foreground">{title}</p>
        <p className="text-footnote text-muted-foreground">{detail}</p>
      </div>
      {onDelete ? (
        <Button size={28} variant="secondary" data-import-delete={attr} onClick={onDelete}>Delete imported</Button>
      ) : null}
      <Button size={28} variant="secondary" data-import-start={attr} onClick={onImport}>Import…</Button>
    </div>
  );
}
