import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/chat")({ component: ChatPlaceholder });

// Halaman chat lama (src/legacy/chat-page.tsx) masih terikat Supabase/i18n dan belum ikut build; 8a-lanjutan memindahkannya ke sini.
function ChatPlaceholder() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6 text-sm text-muted-foreground" data-testid="chat-placeholder">
      Chat is being migrated to the local backend.
    </div>
  );
}
