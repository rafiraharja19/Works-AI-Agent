import { Button } from "@/components/ui/button";
import { finishEdit, saveEdit, type EditSession } from "@/lib/docx-edit";

/** Tombol mode edit di bar tab Word (34.19d). */
export function EditActions({ tabId, session, onEdit }: { tabId: string; session: EditSession | null; onEdit: () => void }) {
  if (!session) {
    return (
      <Button variant="secondary" size={28} className="mr-1 shrink-0" onClick={onEdit}>
        Edit
      </Button>
    );
  }
  return (
    <>
      <Button variant="primary" size={28} className="mr-1 shrink-0" disabled={!session.dirty || session.saving} onClick={() => void saveEdit(tabId)}>
        Save
      </Button>
      <Button variant="secondary" size={28} className="mr-1 shrink-0" disabled={session.saving} onClick={() => finishEdit(tabId)}>
        Done
      </Button>
    </>
  );
}
