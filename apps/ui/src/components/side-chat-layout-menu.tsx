import { Columns2, PanelsTopLeft, Maximize2, Minimize2, PanelBottom, PanelLeft, PanelRight, PanelTop, PictureInPicture2, type LucideIcon } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";
import { setSideChatLayout, useSideChatLayout, type SideChatPosition } from "@/lib/side-chat/layout";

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
  const move = layout.position === "float" ? "" : layout.position;

  const setArrange = (value: string) => {
    if (value === "fill") setSideChatLayout({ fill: true });
    else if (value === "float") setSideChatLayout({ fill: false, position: "float" });
    else setSideChatLayout({ fill: false, position: layout.position === "float" ? "right" : layout.position });
  };

  // Satu klik: Fill bolak-balik (Foto 1); menu lengkap (Foto 6) ada di tombol sebelahnya.
  const toggleFill = () => setSideChatLayout({ fill: !layout.fill });

  return (
    <>
      <IconButton label={layout.fill ? t("bot.sideChatRestore") : t("bot.sideChatFillPanel")} size="sm" showTooltip aria-pressed={layout.fill} onClick={toggleFill}>
        {layout.fill ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
      </IconButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t("bot.sideChatLayout")} size="sm" showTooltip>
            <Maximize2 aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[12rem] rounded-xl p-1.5 shadow-popover">
          <DropdownMenuLabel className="text-footnote font-normal text-muted-foreground">{t("bot.sideChatMove")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={move} onValueChange={(value) => setSideChatLayout({ position: value as SideChatPosition, fill: false })}>
            {MOVES.map(({ value, icon: Icon, key }) => (
              <DropdownMenuRadioItem key={value} value={value} className="gap-2 rounded-lg">
                <Icon className="icon-md" aria-hidden="true" />
                {t(key)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-footnote font-normal text-muted-foreground">{t("bot.sideChatArrange")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={arrange} onValueChange={setArrange}>
            <DropdownMenuRadioItem value="fill" className="gap-2 rounded-lg">
              <Maximize2 className="icon-md" aria-hidden="true" />
              {t("bot.sideChatFill")}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="split" className="gap-2 rounded-lg">
              <Columns2 className="icon-md" aria-hidden="true" />
              {t("bot.sideChatSplit")}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="float" className="gap-2 rounded-lg">
              <PictureInPicture2 className="icon-md" aria-hidden="true" />
              {t("bot.sideChatFloat")}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
