import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";

type Request = { message: string; title: string; confirmLabel: string; destructive: boolean; resolve: (value: boolean) => void };
type ConfirmOptions = { title?: string; confirmLabel?: string; destructive?: boolean };

let open: ((request: Request) => void) | null = null;

/** Pengganti `window.confirm`: dialog aplikasi yang konsisten dan bisa diuji. Tanpa `<ConfirmHost />` (mis. di test) jatuh ke `window.confirm`. */
export function confirmAction(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const destructive = options.destructive ?? /^\s*(delete|remove)\b/i.test(message);
  if (!open) return Promise.resolve(typeof window !== "undefined" && typeof window.confirm === "function" ? window.confirm(message) : false);
  return new Promise<boolean>((resolve) => {
    open?.({
      message,
      title: options.title ?? (destructive ? "Are you sure?" : "Please confirm"),
      confirmLabel: options.confirmLabel ?? (destructive ? "Delete" : "Confirm"),
      destructive,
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
      confirmLabel={request?.confirmLabel ?? "Confirm"}
      cancelLabel="Cancel"
      destructive={request?.destructive ?? false}
      onConfirm={() => finish(true)}
    />
  );
}
