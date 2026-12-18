import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { BookmarksImport } from "./bookmarks-section";
import { CookiesSection } from "./cookies-section";
import { HistoryImportSection } from "./history-import-section";

/** Menu ⋯ > Import browser data…: satu dialog untuk impor bookmark, riwayat, dan cookie (dan hapus data impor). Alur tiap kategori berjalan di dalam dialog. */
export function ImportDataDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-modal="true" data-browser-import-dialog="" size="md" className="max-h-[85vh] overflow-y-auto">
        <DialogTitle>Import browser data</DialogTitle>
        <DialogDescription>Bring bookmarks, history, or cookies from another browser. Each import asks you to confirm before anything is saved.</DialogDescription>
        <div className="flex flex-col gap-2">
          <BookmarksImport />
          <HistoryImportSection />
          <CookiesSection />
        </div>
        <p className="text-footnote text-muted-foreground">Chrome and Edge cookies are not offered: they lock their cookies to the browser, so Works cannot read them. Export a cookies file from them instead.</p>
        <DialogFooter>
          <Button size={28} variant="secondary" onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
