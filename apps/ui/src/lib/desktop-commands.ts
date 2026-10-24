import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { startNewConversation } from "@/lib/chat-store";

/** Perintah dari menu aplikasi Electron (apps/desktop/src/app-menu.mjs). Di browser biasa jembatan tidak ada dan tidak terjadi apa-apa. */
export function useDesktopCommands(toggleSidebar: () => void) {
  const navigate = useNavigate();
  useEffect(() => {
    return window.works?.desktop?.onCommand?.((command) => {
      if (command === "new-chat") {
        void navigate({ to: "/chat" });
        startNewConversation();
      } else if (command === "settings") void navigate({ to: "/settings", search: { section: "models" } });
      else if (command === "toggle-sidebar") toggleSidebar();
    });
  }, [navigate, toggleSidebar]);
}
