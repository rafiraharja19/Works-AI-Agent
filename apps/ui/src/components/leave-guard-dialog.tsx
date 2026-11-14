import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";

type LeaveGuardDialogProps = {
  open: boolean;
  /** Nama yang diubah, mis. "Personal"; dipakai di kalimat penjelasan. */
  subject: string;
  onKeepEditing: () => void;
  onDiscard: () => void;
};

/** Dialog L0.2: Keep editing (kiri, fokus awal) dan Discard changes (merah, kanan). Esc/klik luar = Keep editing. */
export function LeaveGuardDialog({ open, subject, onKeepEditing, onDiscard }: LeaveGuardDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onKeepEditing()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>
            You changed {subject}. If you leave now, those changes are lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          <UnstyledButton
            type="button"
            onClick={onDiscard}
            className={cn(buttonVariants({ variant: "destructive" }))}
          >
            Discard changes
          </UnstyledButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
