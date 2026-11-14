import { Check } from "lucide-react";
import { Toaster } from "sonner";
import { TOAST_DURATION } from "@/lib/notify";

/** Toaster aplikasi: pil gelap di tengah bawah (`.toast` mockup: `--fill-primary`/`--on-primary`, 12 px, radius 10, padding 8×12). */
export function AppToaster() {
  return (
    <Toaster
      position="bottom-center"
      duration={TOAST_DURATION.error}
      icons={{ success: <Check className="icon-sm" aria-hidden="true" /> }}
      style={{ zIndex: "var(--z-toast)" }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: "inset-x-0 mx-auto flex w-fit items-center gap-3 rounded-lg bg-foreground px-3 py-2 text-footnote text-background shadow-popover",
          actionButton: "cursor-pointer underline",
        },
      }}
    />
  );
}
