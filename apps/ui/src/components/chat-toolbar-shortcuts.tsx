import { useState } from "react";
import { Download, Folder, Globe, SquareTerminal } from "lucide-react";
import { toast } from "sonner";
import { ChatExportDialog } from "@/components/chat-export-dialog";
import { IconButton } from "@/components/icon-button";
import { ApiError, apiJson } from "@/lib/api";
import { buildConversationExport, downloadExport, type ConversationExportFormat } from "@/lib/chat-export";
import { listMessages } from "@/lib/conversations";
import { useI18n } from "@/lib/i18n";

const NO_FOLDER = "No folder is allowed yet. Add one in Settings › Access.";

/**
 * Pintasan bilah ikon toolbar chat (mockup `sidebar`, urutan: Globe, Folder, Terminal, Export):
 * - Globe: tampilkan browser Works yang tersambung (backend `POST /api/browser/show`);
 * - Folder dan Terminal: hanya di Electron; folder = folder izin pertama menurut backend, UI tidak mengirim jalur;
 * - Export: unduh percakapan aktif lewat dialog format.
 */
export function ChatToolbarShortcuts({ conversationId, title }: { conversationId: string | null; title: string }) {
  const { lang, t } = useI18n();
  const desktop = typeof window === "undefined" ? undefined : window.works?.desktop;
  const [exportOpen, setExportOpen] = useState(false);

  const showBrowser = async () => {
    try {
      await apiJson("/api/browser/show", { method: "POST" });
    } catch (error) {
      toast.error(error instanceof ApiError && error.code ? browserMessage(error.code, error.message) : "Could not show the browser.");
    }
  };
  const openFolder = async () => {
    const result = await desktop?.openEnvironmentFolder().catch(() => "error");
    if (result === "no_folder") toast.info(NO_FOLDER);
    else if (result !== "ok") toast.error("Could not open the folder.");
  };
  const openTerminal = async () => {
    const result = await desktop?.openTerminal().catch(() => "error");
    if (result === "no_folder") toast.info(NO_FOLDER);
    else if (result !== "ok") toast.error("Could not open PowerShell.");
  };
  const exportConversation = async (format: ConversationExportFormat) => {
    if (!conversationId) return;
    try {
      const rows = await listMessages(conversationId);
      if (rows.length === 0) {
        toast.info(t("bot.exportConversationEmpty"));
        setExportOpen(false);
        return;
      }
      downloadExport(buildConversationExport(title || t("bot.newChatTitle"), rows, lang, format));
      toast.success(t("bot.exportConversationSuccess"));
      setExportOpen(false);
    } catch {
      toast.error(t("bot.exportConversationFailed"));
    }
  };

  return (
    <>
      <IconButton label="Show browser" size="sm" showTooltip onClick={() => void showBrowser()} data-toolbar-shortcut="browser">
        <Globe aria-hidden="true" />
      </IconButton>
      {desktop ? (
        <>
          <IconButton label="Open environment folder" size="sm" showTooltip onClick={() => void openFolder()} data-toolbar-shortcut="folder">
            <Folder aria-hidden="true" />
          </IconButton>
          <IconButton label="Open PowerShell" size="sm" showTooltip onClick={() => void openTerminal()} data-toolbar-shortcut="terminal">
            <SquareTerminal aria-hidden="true" />
          </IconButton>
        </>
      ) : null}
      {conversationId ? (
        <>
          <IconButton label="Export conversation" size="sm" showTooltip onClick={() => setExportOpen(true)} data-toolbar-shortcut="export">
            <Download aria-hidden="true" />
          </IconButton>
          <ChatExportDialog open={exportOpen} onOpenChange={setExportOpen} onDownload={exportConversation} />
        </>
      ) : null}
    </>
  );
}

function browserMessage(code: string, fallback: string): string {
  if (code === "browser_disabled") return "The browser is off. Turn it on in Settings › Browser & vault.";
  if (code === "browser_personal_mode") return "Personal mode uses your everyday browser; open it yourself.";
  return fallback || "Could not show the browser.";
}
