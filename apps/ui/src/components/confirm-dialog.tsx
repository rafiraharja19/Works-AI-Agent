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
import { CodeView } from "@/components/code-view";
import { cn } from "@/lib/utils";
import { UnstyledButton } from "@/components/ui/unstyled";

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** Perintah/jalur panjang: blok monospace yang bergulir mendatar, kartu tidak melebar. */
  code?: string;
  /** Rincian tambahan di dalam dialog (mis. ukuran unduhan dan ruang disk tersisa, 25.8). */
  children?: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  confirmDisabled?: boolean;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  code,
  children,
  confirmLabel,
  cancelLabel,
  confirmDisabled = false,
  destructive = false,
  onConfirm,
}: ConfirmDialogProps) {
  const [pending, setPending] = React.useState(false);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const triggerRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    const rememberTrigger = (event: Event) => {
      if (open || !(event.target instanceof Element)) return;
      // Item menu hilang begitu dipilih; pemicunya adalah tombol yang membuka menu itu.
      if (event.target.closest("[role='menu']")) return;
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
        <AlertDialogHeader className="min-w-0">
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line [overflow-wrap:anywhere]">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {code ? (
          <div className="min-w-0">
            <CodeView code={code} variant="compact" label="Command" className="rounded-lg" />
          </div>
        ) : null}
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelRef} disabled={pending}>
            {cancelLabel}
          </AlertDialogCancel>
          {/* AlertDialogPrimitive.Action DIPAKAI LANGSUNG (bukan wrapper `AlertDialogAction` shadcn): wrapper itu selalu
              menyisipkan `buttonVariants()` bawaan (primary) lewat asChild-merge Radix, sehingga varian destructive tidak
              bisa menang. buttonVariants() di sini dipanggil dengan varian yang benar dan menjadi satu-satunya sumber kelas. */}
          <AlertDialogPrimitive.Action asChild>
            <UnstyledButton
              type="button"
              disabled={pending || confirmDisabled}
              onClick={(event) => {
                event.preventDefault();
                void confirm();
              }}
              className={cn(buttonVariants({ variant: destructive ? "destructive" : "primary" }))}
            >
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {confirmLabel}
            </UnstyledButton>
          </AlertDialogPrimitive.Action>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
