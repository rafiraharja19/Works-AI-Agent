import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { Row, useAction } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { WarningCard } from "@/components/warning-card";
import { confirmAction } from "@/lib/confirm";
import { secretsApi, type MasterKeyStatus } from "@/lib/settings-api";

const TITLE: Record<Exclude<MasterKeyStatus["state"], "ok">, string> = {
  missing: "The encryption key for your saved secrets is missing.",
  changed: "The encryption key on this computer has changed.",
  unreadable: "Some saved secrets cannot be opened.",
};
const PHONE_SECRET = "webpush_vapid_private";

/** Status kunci utama ikut `GET /api/secrets`; null bila semua rahasia bisa dibuka. */
function useKeyProblem() {
  const query = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list, retry: false });
  const status = query.data?.master_key;
  return status && status.state !== "ok" ? { ...status, state: status.state, canAnswer: query.data?.can_answer } : null;
}

/** Nama rahasia dan entri brankas yang tidak terbuka, untuk tanda di barisnya (38.8a). Tanpa nilai. */
export function useUnreadable() {
  const items = useKeyProblem()?.unreadable ?? [];
  const names = (kind: string) => new Set(items.filter((item) => item.kind === kind).map((item) => item.name));
  return { secrets: names("secret"), vault: names("vault"), whatsapp: names("whatsapp").size > 0 };
}

export function CannotOpen() {
  return <span className="text-footnote text-status-warning-text">Cannot be opened. Enter it again.</span>;
}

/** Baris tambahan di kartu yang barisnya tidak bisa membawa tanda sendiri (mis. form isi ulang). */
export function CannotOpenRow({ label, show }: { label: string; show: boolean }) {
  return show ? <Row label={label} description={<CannotOpen />} /> : null;
}

/** Di Settings › Models & keys: satu baris kecil untuk memulihkan, tanpa kartu (Keputusan 1). Yang perlu diisi ulang ditandai di barisnya. */
export function SecretKeyRecovery() {
  const problem = useKeyProblem();
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  if (!problem) return null;

  const missing = problem.state === "missing";
  // Reset hanya setelah ada kunci: tanpa kunci, notifikasi tidak bisa dibuat ulang.
  const phone = !missing && problem.unreadable.some((item) => item.name === PHONE_SECRET);
  if (!missing && !phone) return null;
  const refresh = () => Promise.all(["secrets", "providers", "setup-status"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));

  async function startNewKey() {
    const ok = await confirmAction("Saved secrets stay unreadable until you enter them again. Nothing is deleted.", { title: "Start with a new key?", confirmLabel: "Create key" });
    if (ok && (await run(() => secretsApi.startNewKey(), "New key created"))) await refresh();
  }

  async function resetPhone() {
    const ok = await confirmAction("Paired phones must turn notifications on again.", { title: "Reset phone notifications?", confirmLabel: "Reset", destructive: true });
    if (ok && (await run(() => secretsApi.remove(PHONE_SECRET), "Phone notifications reset"))) await refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-footnote text-muted-foreground">
      <span>{missing ? TITLE.missing : "Phone notifications cannot be opened."}</span>
      <Button size={24} variant="secondary" disabled={busy} onClick={() => void (missing ? startNewKey() : resetPhone())}>
        {missing ? "Start with a new key" : "Reset phone notifications"}
      </Button>
    </div>
  );
}

/** Banner hanya bila ada rahasia tak terbuka DAN Works tidak bisa menjawab sama sekali (38.8b). */
export function useSecretBanner() {
  const problem = useKeyProblem();
  return problem?.canAnswer === false ? problem : null;
}

/** Di atas chat, pola `SetupBanner`. */
export function SecretKeyBanner() {
  const problem = useSecretBanner();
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
