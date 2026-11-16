import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";

type Request = { message: string; title: string; confirmLabel: string; destructive: boolean; code?: string; resolve: (value: boolean) => void };
/** `title` (pertanyaan spesifik, mis. "Remove API key?") dan `confirmLabel` (kata kerja spesifik, mis. "Remove") wajib: tidak ada bawaan generik. `code`: perintah/jalur panjang, tampil di blok monospace yang bergulir mendatar. */
type ConfirmOptions = { title: string; confirmLabel: string; destructive?: boolean; code?: string };

let open: ((request: Request) => void) | null = null;

/** Pengganti `window.confirm`: dialog aplikasi yang konsisten dan bisa diuji. Tanpa `<ConfirmHost />` (mis. di test) jatuh ke `window.confirm`. */
export function confirmAction(message: string, options: ConfirmOptions): Promise<boolean> {
  const destructive = options.destructive ?? false;
  if (!open) return Promise.resolve(typeof window !== "undefined" && typeof window.confirm === "function" ? window.confirm(`${options.title}\n\n${message}${options.code ? `\n\n${options.code}` : ""}`) : false);
  return new Promise<boolean>((resolve) => {
    open?.({
      message,
      title: options.title,
      confirmLabel: options.confirmLabel,
      destructive,
      code: options.code,
      resolve,
    });
  });
}

/** Dipasang sekali di layout akar. */
export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  useEffect(() => {
    open = (next) => setRequest(next);
    return () => {
      open = null;
    };
  }, []);

  function finish(value: boolean) {
    request?.resolve(value);
    setRequest(null);
  }

  return (
    <ConfirmDialog
      open={request !== null}
      onOpenChange={(next) => {
        if (!next) finish(false);
      }}
      title={request?.title ?? ""}
      description={request?.message ?? ""}
      code={request?.code}
      confirmLabel={request?.confirmLabel ?? "Confirm"}
      cancelLabel="Cancel"
      destructive={request?.destructive ?? false}
      onConfirm={() => finish(true)}
    />
  );
}
