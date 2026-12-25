import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { answerClose, usePendingClose } from "@/lib/docx-edit";

/** Simpan / jangan simpan / batal untuk suntingan yang belum disimpan (34.19d). */
export function UnsavedDialog() {
  const pending = usePendingClose();
  return (
    <AlertDialog open={pending !== null} onOpenChange={(open) => !open && void answerClose("cancel")}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Save changes to {pending?.name}?</AlertDialogTitle>
          <AlertDialogDescription>Your changes are lost if you don’t save them.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="destructive" onClick={() => void answerClose("discard")}>
            Don&apos;t save
          </Button>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => void answerClose("save")}>Save changes</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
