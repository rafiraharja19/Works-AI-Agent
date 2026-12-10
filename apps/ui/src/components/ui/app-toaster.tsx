import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { Toaster } from "sonner";
import { TOAST_DURATION } from "@/lib/notify";
import { buttonVariants } from "@/components/ui/button";

/**
 * Toaster aplikasi (29.4): kartu melayang di kanan bawah (mockup-14b `.toast.ta`: 330 px, radius 12, garis + bayangan popover,
 * lencana × di sudut kiri atas, aksi berupa tombol primary kecil). Sonner menyediakan `aria-live="polite"` dan menjeda timer saat hover.
 * Offset 16 px dari tepi (mockup `.toast.ta`); bila composer chat ada di halaman, offset bawah 120 px agar toast di atas composer
 * (mockup tidak menggambar composer; nilai resmi, keputusan pemilik 2026-12-10, dicatat di works-design.md A11).
 * Durasi: galat 4 dtk, Undo/aksi 5 dtk (`TOAST_DURATION`).
 */
export function AppToaster() {
  return (
    <Toaster
      position="bottom-right"
      duration={TOAST_DURATION.error}
      closeButton
      visibleToasts={3}
      icons={{ success: <Check className="icon-sm" aria-hidden="true" /> }}
      offset={16}
      className="[body:has([data-chat-composer])_&]:[--offset-bottom:120px]!"
      style={{ zIndex: "var(--z-toast)", "--width": "330px" } as CSSProperties}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "relative flex w-full items-center gap-3 rounded-xl border border-hairline-strong bg-popover py-3 pl-4 pr-4 text-callout text-popover-foreground shadow-popover",
          title: "font-semibold",
          description: "text-footnote text-muted-foreground",
          content: "flex min-w-0 flex-1 flex-col gap-0.5",
          actionButton: buttonVariants({ variant: "primary", size: 24, className: "ml-auto shrink-0" }),
          closeButton:
            "absolute -left-1.5 -top-1.5 flex size-5 cursor-pointer items-center justify-center rounded-full border border-hairline-strong bg-popover text-muted-foreground hover:text-foreground [&_svg]:icon-sm",
        },
      }}
    />
  );
}
