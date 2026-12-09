/**
 * Dialog tunggal (29.4). `AlertDialog` (konfirmasi destruktif) memakai konstanta yang sama, jadi permukaan, scrim, kepala, kaki,
 * dan gerak identik. Lebar: sm 400 (mockup `.dlg.sm`, ConfirmDialog ≤ 400), md 480 (mockup `.dlg`), lg 672, xl 1024 (tampilan lebar).
 * Radius 16 (`rounded-2xl`, keputusan pemilik 2026-12-10, mockup `.dlg`), bayangan `shadow-popover`, permukaan `popover` (works-design §2.1, "benda melayang"). Radix menjebak fokus,
 * mengembalikannya ke pemicu, menutup dengan Esc dan klik latar, serta mengikat `aria-labelledby`/`aria-describedby` ke Title/Description.
 */
export type DialogSize = "sm" | "md" | "lg" | "xl";

export const dialogSizeClasses: Record<DialogSize, string> = {
  sm: "max-w-[400px]",
  md: "max-w-[480px]",
  lg: "max-w-2xl",
  xl: "max-w-5xl",
};

export const dialogOverlayClass =
  "fixed inset-0 z-(--z-modal) bg-(--overlay) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0";

export const dialogSurfaceClass =
  "fixed left-[50%] top-[50%] z-(--z-modal) grid w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-2xl border border-hairline-strong bg-popover p-6 text-popover-foreground shadow-popover duration-(--duration-base) ease-(--ease-standard) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95";

export const dialogHeaderClass = "flex min-w-0 flex-col gap-1.5 text-left";
export const dialogFooterClass = "flex flex-wrap items-center justify-end gap-2";
export const dialogTitleClass = "text-title font-semibold leading-none tracking-tight";
export const dialogDescriptionClass = "text-body text-muted-foreground";

