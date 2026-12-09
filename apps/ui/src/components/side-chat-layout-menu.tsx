import { AppWindow, Check, Columns2, Maximize2, Minimize2, PanelBottom, PanelLeft, PanelRight, PanelTop, PictureInPicture2, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openActiveSideChatInWindow } from "@/lib/side-chat/window-bridge";
import { setSideChatLayout, useSideChatLayout, type SideChatPosition } from "@/lib/side-chat/layout";

// Gaya v3 (L0.6): ikon di kiri, centang di kanan; titik radio bawaan disembunyikan.
const ITEM = "group pl-2 [&>span:first-child]:hidden";

type Arrange = "fill" | "split" | "float";

const MOVES: Array<{ value: Exclude<SideChatPosition, "float">; icon: LucideIcon; label: string }> = [
  { value: "left", icon: PanelLeft, label: "Left" },
  { value: "right", icon: PanelRight, label: "Right" },
  { value: "top", icon: PanelTop, label: "Top" },
  { value: "bottom", icon: PanelBottom, label: "Bottom" },
];

/** Menu tata letak panel Side Chat (Foto 6): "Move" (kiri/kanan/atas/bawah) dan "Fill and arrange" (Fill, Split, Float). */
export function SideChatLayoutMenu() {
  const layout = useSideChatLayout();
  const arrange: Arrange = layout.fill ? "fill" : layout.position === "float" ? "float" : "split";
  const canOpenWindow = typeof window !== "undefined" && !!window.works?.desktop?.openSideChatWindow; // hanya di aplikasi desktop
  const move = layout.position === "float" ? "" : layout.position;

  const setArrange = (value: string) => {
    if (value === "fill") setSideChatLayout({ fill: true });
    else if (value === "float") setSideChatLayout({ fill: false, position: "float" });
    else setSideChatLayout({ fill: false, position: layout.position === "float" ? "right" : layout.position });
  };

  return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label="Side Chat layout" size={28} showTooltip tooltipSide="bottom">
            {layout.fill ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" wide>
          <DropdownMenuLabel>Move</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={move} onValueChange={(value) => setSideChatLayout({ position: value as SideChatPosition, fill: false })}>
            {MOVES.map(({ value, icon: Icon, label }) => (
              <DropdownMenuRadioItem key={value} value={value} className={ITEM}>
                <Icon aria-hidden="true" />
                {label}
              <Check className="ml-auto invisible group-data-[state=checked]:visible text-accent-link" aria-hidden="true" />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Fill and arrange</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={arrange} onValueChange={setArrange}>
            <DropdownMenuRadioItem value="fill" className={ITEM}>
              <Maximize2 aria-hidden="true" />
              Fill
            <Check className="ml-auto invisible group-data-[state=checked]:visible text-accent-link" aria-hidden="true" />
              </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="split" className={ITEM}>
              <Columns2 aria-hidden="true" />
              Split
            <Check className="ml-auto invisible group-data-[state=checked]:visible text-accent-link" aria-hidden="true" />
              </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="float" className={ITEM}>
              <PictureInPicture2 aria-hidden="true" />
              Float
            <Check className="ml-auto invisible group-data-[state=checked]:visible text-accent-link" aria-hidden="true" />
              </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          {canOpenWindow && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void openActiveSideChatInWindow()}>
                <AppWindow aria-hidden="true" />
                Open in window
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
  );
}
