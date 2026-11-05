import type { ReactNode } from "react";
import { MessageCircleMore } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { SessionRailToggle } from "@/components/inspector/session-rail";
import { useI18n } from "@/lib/i18n";

/**
 * Bilah ikon kanan atas header chat (N14b-67): Session Rail · Side chat · menu ⋯, urutan tetap kiri ke kanan.
 * `onSideChat` sama dengan Ctrl+;; tanpa percakapan aktif (atau incognito) tombolnya nonaktif, bukan hilang.
 */
export function ChatToolbarActions({
  railOpen,
  onToggleRail,
  sideChatOpen,
  onSideChat,
  menu,
}: {
  railOpen: boolean;
  onToggleRail: () => void;
  sideChatOpen: boolean;
  onSideChat?: () => void;
  menu: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <>
      <SessionRailToggle open={railOpen} onToggle={onToggleRail} />
      <IconButton label={t("bot.sideChatOpen")} tooltip={`${t("bot.sideChatOpen")} (Ctrl+;)`} size="sm" showTooltip pressed={sideChatOpen} disabled={!onSideChat} onClick={onSideChat} data-side-chat-toggle="">
        <MessageCircleMore aria-hidden="true" />
      </IconButton>
      {menu}
    </>
  );
}
