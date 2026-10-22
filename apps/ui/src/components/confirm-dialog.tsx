import * as React from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import { Loader2 } from "lucide-react";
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
import { cn } from "@/lib/utils";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  onConfirm,
}: ConfirmDialogProps) {
  const [pending, setPending] = React.useState(false);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const triggerRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    const rememberTrigger = (event: Event) => {
      if (open || !(event.target instanceof Element)) return;
      // Klik pada ikon menghasilkan target <svg> (bukan HTMLElement): ambil kontrol terdekatnya.
      const control = event.target.closest<HTMLElement>("button, a[href], [role='button']");
      if (control) triggerRef.current = control;
      else if (event.target instanceof HTMLElement) triggerRef.current = event.target;
    };
    document.addEventListener("pointerdown", rememberTrigger, true);
    document.addEventListener("keydown", rememberTrigger, true);
    return () => {
      document.removeEventListener("pointerdown", rememberTrigger, true);
      document.removeEventListener("keydown", rememberTrigger, true);
    };
  }, [open]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) triggerRef.current ??= document.activeElement as HTMLElement | null;
    onOpenChange(nextOpen);
    if (!nextOpen) window.setTimeout(() => triggerRef.current?.focus(), 0);
  };

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    try {
      await onConfirm();
      handleOpenChange(false);
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cancelRef.current?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {/* `.btn-secondary` (CSS tak berlapis) memaksa mono + kapital; sufiks `!` menyamakan huruf dengan tombol aksi. */}
          <AlertDialogCancel
            ref={cancelRef}
            disabled={pending}
            className="font-sans! text-sm! font-medium! tracking-normal! normal-case!"
          >
            {cancelLabel}
          </AlertDialogCancel>
          {/* AlertDialogPrimitive.Action DIPAKAI LANGSUNG (bukan wrapper `AlertDialogAction` shadcn):
              wrapper itu selalu menyisipkan `buttonVariants()` default (kelas `.btn-primary`, CSS TAK
              BERLAPIS di styles.css) lewat asChild-merge Radix, yang SELALU menang atas utility
              Tailwind manapun (termasuk `bg-destructive`) sesuai aturan CSS Cascade Layers -- terbukti
              live: tombol "Hapus" tampil hijau accent, bukan merah destructive. buttonVariants() di sini
              dipanggil FRESH dengan varian yang benar, satu-satunya sumber kelas pada tombol ini. */}
          <AlertDialogPrimitive.Action asChild>
            <button
              type="button"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                void confirm();
              }}
              className={cn(buttonVariants({ variant: destructive ? "destructive" : "default" }))}
            >
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {confirmLabel}
            </button>
          </AlertDialogPrimitive.Action>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
