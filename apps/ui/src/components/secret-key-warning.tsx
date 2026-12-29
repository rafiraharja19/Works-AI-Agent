import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { useAction } from "@/components/kit";
import { WarningCard } from "@/components/warning-card";
import { confirmAction } from "@/lib/confirm";
import { secretsApi, type MasterKeyStatus } from "@/lib/settings-api";

const TITLE: Record<Exclude<MasterKeyStatus["state"], "ok">, string> = {
  missing: "The encryption key for your saved secrets is missing.",
  changed: "The encryption key on this computer has changed.",
  unreadable: "Some saved secrets cannot be opened.",
};
const PHONE_SECRET = "webpush_vapid_private";
const TELEGRAM_SECRET = "telegram_bot_token";
const GOOGLE_SECRETS = new Set(["gmail_oauth_client_id", "gmail_oauth_client_secret", "gmail_refresh_token", "drive_refresh_token", "google_picker_api_key"]);

/** Status kunci utama ikut `GET /api/secrets`; null bila semua rahasia bisa dibuka. */
function useKeyProblem() {
  const query = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list, retry: false });
  const status = query.data?.master_key;
  return status && status.state !== "ok" ? { ...status, state: status.state } : null;
}

/** Di Settings › Models & keys: apa yang harus diisi ulang, di mana, dan "Start with a new key" bila kuncinya hilang. */
export function SecretKeyWarning() {
  const problem = useKeyProblem();
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  if (!problem) return null;

  const { state, unreadable } = problem;
  const refresh = () => Promise.all(["secrets", "providers", "setup-status"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  const phone = unreadable.some((item) => item.name === PHONE_SECRET);
  const names = unreadable.filter((item) => item.kind === "secret" && item.name !== PHONE_SECRET).map((item) => item.name);
  const where = [
    names.some((name) => name !== TELEGRAM_SECRET && !GOOGLE_SECRETS.has(name)) ? "API keys on this page" : null,
    names.some((name) => GOOGLE_SECRETS.has(name)) ? "Google in Settings › Google" : null,
    names.includes(TELEGRAM_SECRET) ? "the Telegram token in Settings › Remote" : null,
    unreadable.some((item) => item.kind === "vault") ? "vault entries in Settings › Browser & vault" : null,
    unreadable.some((item) => item.kind === "whatsapp") ? "WhatsApp by linking again in Settings › Remote" : null,
  ].filter(Boolean);

  async function startNewKey() {
    const ok = await confirmAction("Saved secrets stay unreadable until you enter them again. Nothing is deleted.", { title: "Start with a new key?", confirmLabel: "Start new key" });
    if (ok && (await run(() => secretsApi.startNewKey(), "New key created"))) await refresh();
  }

  async function resetPhone() {
    const ok = await confirmAction("Paired phones must turn notifications on again.", { title: "Reset phone notifications?", confirmLabel: "Reset", destructive: true });
    if (ok && (await run(() => secretsApi.remove(PHONE_SECRET), "Phone notifications reset"))) await refresh();
  }

  return (
    <WarningCard
      tone="warning"
      icon={AlertTriangle}
      title={TITLE[state]}
      detail={
        <>
          Cannot be opened: {unreadable.map((item) => item.label).join(", ")}. Nothing was deleted.
          {where.length ? ` Enter these again: ${where.join("; ")}.` : ""}
        </>
      }
      // Reset hanya setelah ada kunci: tanpa kunci, notifikasi tidak bisa dibuat ulang.
      secondaryAction={phone && state !== "missing" ? { label: "Reset phone notifications", disabled: busy, onClick: () => void resetPhone() } : undefined}
      action={state === "missing" ? { label: "Start with a new key", onClick: () => void startNewKey() } : undefined}
    />
  );
}

/** Di atas chat, pola `SetupBanner`. */
export function SecretKeyBanner() {
  const problem = useKeyProblem();
  const navigate = useNavigate();
  if (!problem) return null;
  return (
    <WarningCard
      tone="warning"
      icon={AlertTriangle}
      role="status"
      placement="banner"
      title={TITLE[problem.state]}
      action={{ label: "Review", onClick: () => void navigate({ to: "/settings", search: { section: "models" } }) }}
    />
  );
}
