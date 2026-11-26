import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { WarningCard } from "@/components/warning-card";
import { useSetupStatus } from "@/lib/inbox-api";

/** Di atas chat: pengingat bila belum ada provider siap (berkunci atau lokal); tanpa ini pengguna baru tahu setelah kirim pesan gagal. Tombol membuka Settings › Models & keys. */
export function SetupBanner() {
  const status = useSetupStatus();
  const navigate = useNavigate();
  if (!status.data || status.data.ready) return null;
  return (
    <WarningCard
      tone="warning"
      icon={AlertTriangle}
      role="status"
      placement="banner"
      title="Works is not connected to an AI provider yet, so it cannot answer."
      action={{ label: "Finish setup", onClick: () => void navigate({ to: "/settings", search: { section: "models", seg: "pm", add: true } }) }}
    />
  );
}
