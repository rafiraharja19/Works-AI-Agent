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
import { useI18n } from "@/lib/i18n";
import { openActiveSideChatInWindow } from "@/lib/side-chat/window-bridge";
import { setSideChatLayout, useSideChatLayout, type SideChatPosition } from "@/lib/side-chat/layout";

// Gaya v3 (L0.6): ikon di kiri, centang di kanan; titik radio bawaan disembunyikan.
const ITEM = "group gap-2.5 pl-2 [&>span:first-child]:hidden";

type Arrange = "fill" | "split" | "float";

const MOVES: Array<{ value: Exclude<SideChatPosition, "float">; icon: LucideIcon; key: "bot.sideChatMoveLeft" | "bot.sideChatMoveRight" | "bot.sideChatMoveTop" | "bot.sideChatMoveBottom" }> = [
  { value: "left", icon: PanelLeft, key: "bot.sideChatMoveLeft" },
  { value: "right", icon: PanelRight, key: "bot.sideChatMoveRight" },
  { value: "top", icon: PanelTop, key: "bot.sideChatMoveTop" },
  { value: "bottom", icon: PanelBottom, key: "bot.sideChatMoveBottom" },
];

/** Menu tata letak panel Side Chat (Foto 6): "Move" (kiri/kanan/atas/bawah) dan "Fill and arrange" (Fill, Split, Float). */
export function SideChatLayoutMenu() {
  const { t } = useI18n();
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
          <IconButton label={t("bot.sideChatLayout")} size="sm" showTooltip>
            {layout.fill ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" wide>
          <DropdownMenuLabel className="px-2 pb-0.5 pt-1.5 text-caption font-normal text-muted-foreground">{t("bot.sideChatMove")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={move} onValueChange={(value) => setSideChatLayout({ position: value as SideChatPosition, fill: false })}>
            {MOVES.map(({ value, icon: Icon, key }) => (
              <DropdownMenuRadioItem key={value} value={value} className={ITEM}>
                <Icon className="icon-md text-muted-foreground" aria-hidden="true" />
                {t(key)}
              <Check className="ml-auto icon-md invisible group-data-[state=checked]:visible" aria-hidden="true" />
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="px-2 pb-0.5 pt-1.5 text-caption font-normal text-muted-foreground">{t("bot.sideChatArrange")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={arrange} onValueChange={setArrange}>
            <DropdownMenuRadioItem value="fill" className={ITEM}>
              <Maximize2 className="icon-md text-muted-foreground" aria-hidden="true" />
              {t("bot.sideChatFill")}
            <Check className="ml-auto icon-md invisible group-data-[state=checked]:visible" aria-hidden="true" />
              </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="split" className={ITEM}>
              <Columns2 className="icon-md text-muted-foreground" aria-hidden="true" />
              {t("bot.sideChatSplit")}
            <Check className="ml-auto icon-md invisible group-data-[state=checked]:visible" aria-hidden="true" />
              </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="float" className={ITEM}>
              <PictureInPicture2 className="icon-md text-muted-foreground" aria-hidden="true" />
              {t("bot.sideChatFloat")}
            <Check className="ml-auto icon-md invisible group-data-[state=checked]:visible" aria-hidden="true" />
              </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          {canOpenWindow && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="gap-2.5 pl-2" onSelect={() => void openActiveSideChatInWindow()}>
                <AppWindow className="icon-md text-muted-foreground" aria-hidden="true" />
                {t("bot.sideChatOpenWindow")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
  );
}
