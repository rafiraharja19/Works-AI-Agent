/** Shared geometry and interaction states for sidebar rows. */
export const sidebarRowBase =
  "flex min-h-[34px] w-full items-center gap-2 rounded-lg px-2.5 py-0.5 text-body transition-colors ";
/** Compact variant for the sidebar footer: same type size as history rows, less height. */
export const sidebarFooterRow =
  "flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-0.5 text-body transition-colors ";
export const sidebarRowQuiet = "text-muted-foreground hover:bg-secondary hover:text-foreground";
export const sidebarRowDanger =
  "text-muted-foreground hover:bg-status-danger-bg hover:text-destructive-text disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-muted-foreground";
export const sidebarRowIcon = "size-4 shrink-0";
