import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ChevronUp, KeyRound, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { UnstyledButton } from "@/components/ui/unstyled";
import { IconButton } from "@/components/icon-button";
import { Badge, FormRow, PaneCard, QueryState, inputClass, useAction } from "@/components/kit";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { KeyImportDialog } from "@/components/settings/key-import-dialog";
import { confirmAction } from "@/lib/confirm";
import { providersApi, secretsApi, type Provider, type ProviderKey, type SecretStatus } from "@/lib/settings-api";
import { BrandLogo, ProviderLogo } from "@/components/provider-logo";

const KEYS_PAGE_SIZE = 8;

function statusBadge(secret: SecretStatus) {
  if (secret.source === "gui") return <Badge tone="good">Saved in the app</Badge>;
  if (secret.source === "env") return <Badge tone="warn">Set outside the app</Badge>;
  return <Badge>Not set</Badge>;
}

type KeyGroup = "AI models" | "Web search" | "Coding agents";

/** Kelompok per kegunaan (22.2-r). Token Telegram (Remote) dan rahasia Google OAuth/Drive (segmen Google) tidak tampil di sini. */
const HIDDEN = new Set([
  "telegram_bot_token",
  "gmail_oauth_client_id",
  "gmail_oauth_client_secret",
  "gmail_refresh_token",
  "drive_refresh_token",
  "google_picker_api_key",
]);
const WEB_SEARCH = new Set(["tavily_api_key", "brave_api_key"]);
const CODING = new Set(["claude_code_oauth_token"]);
const groupOf = (name: string): KeyGroup => (WEB_SEARCH.has(name) ? "Web search" : CODING.has(name) ? "Coding agents" : "AI models");
const GROUPS: KeyGroup[] = ["AI models", "Web search", "Coding agents"];

/** Nama pendek dan keterangan satu baris per kunci; kunci yang tidak dikenal memakai nama dan keterangan umum. */
const KEY_TEXT: Record<string, { label: string; hint: string }> = {
  gemini_api_key: { label: "Google Gemini", hint: "Used by the built-in provider" },
  groq_api_key: { label: "Groq", hint: "Used only after you add Groq as a provider" },
  anthropic_api_key: { label: "Anthropic", hint: "Used only after you add Anthropic as a provider" },
  tavily_api_key: { label: "Tavily", hint: "Main web search" },
  brave_api_key: { label: "Brave Search", hint: "Used when Tavily is out of quota or not answering" },
  claude_code_oauth_token: { label: "Claude Code token", hint: "For the reviewer and coding agents (claude setup-token)" },
};

/** Kunci bawaan yang milik penyedia model → `provider_id` untuk logo (30.5b); layanan pencarian/token agen tanpa logo. */
const KEY_PROVIDER: Record<string, string> = { gemini_api_key: "gemini", groq_api_key: "groq", anthropic_api_key: "anthropic" };

export function isLocalWithoutKeys(provider: Provider): boolean {
  if (provider.keys.length > 0 || provider.api_key_ref) return false;
  if (provider.id === "ollama" || provider.id === "lmstudio") return true;
  if (provider.base_url && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(provider.base_url)) return true;
  return false;
}

export function ownedSecretNames(providers: Provider[]): Set<string> {
  const names = new Set<string>();
  for (const provider of providers) {
    const refs = [provider.api_key_ref, ...(provider.extra_key_refs ?? []), ...provider.keys.map((k) => k.ref)];
    for (const ref of refs) {
      if (!ref) continue;
      if (ref.startsWith("secret:")) names.add(ref.slice(7));
      else if (ref.startsWith("env:")) names.add(ref.slice(4).toLowerCase());
    }
  }
  return names;
}

export function formatCompactTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(tokens));
}

function disabledReasonText(reason: string | null, lastErrorCode?: number | null): string {
  const code = reason ?? (lastErrorCode ? `http_${lastErrorCode}` : null);
  if (code === "http_402") return "billing issue";
  return "key rejected";
}

function remainingSeconds(key: ProviderKey, nowMs: number, fetchedAtMs: number): number {
  if (key.state !== "cooldown") return 0;
  if (key.cooldown_until) {
    const target = Date.parse(key.cooldown_until);
    if (Number.isFinite(target)) {
      return Math.max(0, Math.ceil((target - nowMs) / 1000));
    }
  }
  const elapsed = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));
  return Math.max(0, key.cooldown_seconds - elapsed);
}

/** Ticker 1 detik hanya aktif bila ada kunci yang sedang cooldown. */
function useCooldownClock(active: boolean): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return nowMs;
}

/** Nama rahasia di penyimpanan untuk sebuah referensi kunci (`env:NAMA` membaca rahasia GUI `nama`); null bila tak bisa diisi dari aplikasi. */
function secretNameOf(ref: string): string | null {
  const name = ref.startsWith("secret:") ? ref.slice(7) : ref.startsWith("env:") ? ref.slice(4).toLowerCase() : "";
  return SECRET_NAME_PATTERN.test(name) ? name : null;
}

/** Isi nilai baru untuk satu referensi kunci; nilai tersimpan tidak pernah dibaca. */
function ReplaceKeyForm({ name, label, onDone }: { name: string; label: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [value, setValue] = useState("");
  return (
    <form
      className="flex basis-full flex-wrap gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!value.trim()) return;
        if (await run(() => secretsApi.save(name, value.trim()), "Key saved")) {
          onDone();
          await Promise.all(["providers", "secrets", "setup-status"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
        }
      }}
    >
      <input className={`${inputClass} min-w-0 flex-1`} type="password" autoComplete="off" placeholder="Paste the key" aria-label={`New value for ${label}`} value={value} onChange={(event) => setValue(event.target.value)} />
      <Button size={24} type="submit" variant="secondary" disabled={busy || !value.trim()}>
        Save key
      </Button>
      <Button size={24} type="button" variant="secondary" onClick={onDone}>
        Cancel
      </Button>
    </form>
  );
}

/** Baris provider yang dapat dibuka menjadi daftar kunci pool (25.9, mockup-fase-25-34.html tab D1). Tanpa `onToggle` (halaman provider) daftar selalu terbuka dan tiap kunci bisa diganti. */
export function ProviderKeysRow({
  provider,
  allProviders,
  open,
  onToggle,
  onOpenImport,
  fetchedAtMs,
}: {
  provider: Provider;
  allProviders: Provider[];
  open: boolean;
  onToggle?: () => void;
  onOpenImport: (provider: Provider) => void;
  fetchedAtMs: number;
}) {
  const dev = useDeveloperMode();
  const queryClient = useQueryClient();
  const panelId = useId();
  const { busy, run } = useAction();
  const [showAll, setShowAll] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);

  const hasCoolingInData = provider.keys.some((key) => key.state === "cooldown");
  const nowMs = useCooldownClock(hasCoolingInData);

  const liveKeys = useMemo(
    () =>
      provider.keys.map((key) => {
        const rem = remainingSeconds(key, nowMs, fetchedAtMs);
        const effectiveState = key.state === "cooldown" && rem <= 0 ? "active" : key.state;
        return { key, remaining: rem, effectiveState };
      }),
    [provider.keys, nowMs, fetchedAtMs],
  );

  // Bila hitung mundur baru saja selesai di sisi klien, segarkan daftar provider dari backend sekali.
  const prevCoolingRef = useRef(hasCoolingInData);
  const currentCooling = liveKeys.some((item) => item.effectiveState === "cooldown");
  useEffect(() => {
    if (prevCoolingRef.current && !currentCooling && hasCoolingInData) {
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
    }
    prevCoolingRef.current = currentCooling;
  }, [currentCooling, hasCoolingInData, queryClient]);

  const totalKeys = liveKeys.length;
  const coolingItems = liveKeys.filter((item) => item.effectiveState === "cooldown");
  const disabledItems = liveKeys.filter((item) => item.effectiveState === "disabled");
  const readyItems = liveKeys.filter((item) => item.effectiveState === "active" && item.key.has_key);
  const coolingCount = coolingItems.length;
  const disabledCount = disabledItems.length;
  const readyCount = readyItems.length;
  const hasAnyKey = liveKeys.some((item) => item.key.has_key);
  const allAtLimit = totalKeys > 0 && hasAnyKey && readyCount === 0 && coolingCount > 0;
  const allDisabled = totalKeys > 0 && disabledCount === totalKeys;
  const shortestCooldown = coolingItems.reduce((min, item) => (min === 0 || item.remaining < min ? item.remaining : min), 0);

  const firstReadyRef = readyItems[0]?.key.ref ?? null;
  const showInUse = provider.key_strategy === "priority" || readyCount === 1;

  const strategyNote =
    totalKeys > 1
      ? provider.key_strategy === "priority"
        ? "uses the first ready key, moves on at the limit"
        : "takes turns across ready keys"
      : null;

  const subtitleParts: string[] = [];
  if (totalKeys === 0) {
    subtitleParts.push("No keys yet");
  } else {
    subtitleParts.push(`${totalKeys} ${totalKeys === 1 ? "key" : "keys"}`);
    if (coolingCount > 0) subtitleParts.push(`${coolingCount} cooling down`);
    if (disabledCount > 0) subtitleParts.push(`${disabledCount} disabled`);
    if (strategyNote) subtitleParts.push(strategyNote);
  }

  const collapsedHint = !open && totalKeys === 1 ? liveKeys[0]?.key.hint : null;
  const visibleKeys = showAll ? liveKeys : liveKeys.slice(0, KEYS_PAGE_SIZE);

  async function handleResetCooldowns() {
    if (await run(() => providersApi.resetKeys(provider.id), "Cooldowns reset")) {
      await queryClient.invalidateQueries({ queryKey: ["providers"] });
    }
  }

  async function handleReenableKeys() {
    if (await run(() => providersApi.resetKeys(provider.id), "Keys re-enabled")) {
      await queryClient.invalidateQueries({ queryKey: ["providers"] });
    }
  }

  async function handleRemoveKey(key: ProviderKey, displayLabel: string) {
    const ok = await confirmAction(`Remove ${displayLabel} from ${provider.name}? Works will stop using this key.`, {
      title: "Remove API key?",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;

    const currentRefs = [provider.api_key_ref, ...(provider.extra_key_refs ?? [])].filter((ref): ref is string => Boolean(ref));
    const remainingRefs = currentRefs.filter((ref) => ref !== key.ref);
    const nextPrimary = remainingRefs[0] ?? null;
    const nextExtras = remainingRefs.slice(1);

    const saved = await run(async () => {
      await providersApi.save(provider.id, {
        kind: provider.kind,
        name: provider.name,
        base_url: provider.base_url,
        api_key_ref: nextPrimary,
        extra_key_refs: nextExtras,
        key_strategy: provider.key_strategy,
        enabled: provider.enabled,
        daily_request_limit: provider.daily_request_limit,
      });
      if (key.ref.startsWith("secret:")) {
        const usedElsewhere = allProviders.some(
          (other) =>
            other.id !== provider.id &&
            (other.api_key_ref === key.ref || (other.extra_key_refs ?? []).includes(key.ref)),
        );
        if (!usedElsewhere) {
          try {
            await secretsApi.remove(key.ref.slice(7));
          } catch {
            // abaikan bila rahasia sudah tidak ada di penyimpanan
          }
        }
      }
    }, "Key removed");

    if (saved) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["providers"] }),
        queryClient.invalidateQueries({ queryKey: ["secrets"] }),
        queryClient.invalidateQueries({ queryKey: ["setup-status"] }),
      ]);
    }
  }

  const title = (
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <ProviderLogo providerId={provider.id} />
            {provider.name}
          </span>
          <span className="text-footnote text-muted-foreground">{subtitleParts.join(" · ")}</span>
        </span>
  );

  return (
    <li className="border-t-[0.5px] border-border first:border-t-0">
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-[9px] text-callout">
        {onToggle ? (
          <UnstyledButton
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className="flex min-w-0 flex-1 basis-48 items-center gap-2 rounded-control py-0.5 text-left hover:text-foreground"
          >
            {open ? (
              <ChevronDown className="icon-sm shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronRight className="icon-sm shrink-0 text-muted-foreground" aria-hidden />
            )}
            {title}
          </UnstyledButton>
        ) : (
          <div className="flex min-w-0 flex-1 basis-48 items-center gap-2 py-0.5">{title}</div>
        )}
        {collapsedHint ? <span className="font-mono text-footnote text-muted-foreground">{collapsedHint}</span> : null}
        {!hasAnyKey ? (
          <Badge>Not set</Badge>
        ) : allAtLimit ? (
          <Badge tone="warn">All at limit</Badge>
        ) : disabledCount > 0 ? (
          <Badge tone="bad">{disabledCount} disabled</Badge>
        ) : (
          <Badge tone="good">Saved</Badge>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton size={28} label={`More actions for ${provider.name}`}>
              <MoreHorizontal />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onOpenImport(provider)}>Import keys…</DropdownMenuItem>
            {coolingCount > 0 || disabledCount > 0 ? (
              <DropdownMenuItem disabled={busy} onSelect={() => void handleReenableKeys()}>
                Re-enable keys
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {open ? (
        <div id={panelId} role="region" aria-label={`Keys for ${provider.name}`}>
          {allAtLimit ? (
            <p className="mx-3.5 mb-2 ml-8 rounded-control bg-warning-bg px-2.5 py-2 text-footnote text-warning">
              All {totalKeys} {totalKeys === 1 ? "key is" : "keys are"} at their limit. Chat uses the fallback model from Roles until a key is ready
              {shortestCooldown > 0 ? `, in about ${shortestCooldown} ${shortestCooldown === 1 ? "second" : "seconds"}` : ""}.
            </p>
          ) : allDisabled ? (
            <p className="mx-3.5 mb-2 ml-8 rounded-control bg-status-danger-bg px-2.5 py-2 text-footnote text-destructive-text">
              All {totalKeys} {totalKeys === 1 ? "key is" : "keys are"} disabled. Chat uses the fallback model from Roles until you import new keys or re-enable them.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 border-t-[0.5px] border-border bg-surface py-2 pl-8 pr-3.5">
            <Button size={24} variant="secondary" disabled={busy} onClick={() => onOpenImport(provider)}>
              Import keys
            </Button>
            <Button size={24} variant="secondary" disabled={busy || coolingCount === 0} onClick={() => void handleResetCooldowns()}>
              Reset cooldowns
            </Button>
            <span className="ml-auto text-footnote text-muted-foreground">Calls and tokens since Works started</span>
          </div>

          {visibleKeys.length > 0 ? (
            <ul>
              {visibleKeys.map(({ key, remaining, effectiveState }, index) => {
                const isInUse = effectiveState === "active" && key.has_key && showInUse && key.ref === firstReadyRef;
                const dotClass =
                  effectiveState === "disabled"
                    ? "bg-status-danger"
                    : effectiveState === "cooldown" || !key.has_key
                      ? "bg-warning"
                      : "bg-success";
                const statusLabel =
                  effectiveState === "disabled"
                    ? `Disabled · ${disabledReasonText(key.reason, key.last_error_code)}`
                    : effectiveState === "cooldown"
                      ? `Cooling down · ${remaining}s`
                      : !key.has_key
                        ? "No key"
                        : isInUse
                          ? "Ready · in use"
                          : "Ready";
                const hintLabel = key.hint ?? (dev ? key.ref : `Key ${index + 1}`);
                const calls = key.calls ?? 0;
                const tokens = key.tokens ?? 0;

                return (
                  <li
                    key={key.ref}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t-[0.5px] border-border py-2 pl-8 pr-3.5 text-footnote"
                  >
                    <span className="inline-flex min-w-40 items-center gap-1.5 text-foreground">
                      <span aria-hidden className={`size-2 shrink-0 rounded-full ${dotClass}`} />
                      <span>{statusLabel}</span>
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">{hintLabel}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {calls} {calls === 1 ? "call" : "calls"}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{formatCompactTokens(tokens)} tokens</span>
                    {!onToggle && secretNameOf(key.ref) ? (
                      <Button size={24} variant="secondary" aria-expanded={replacing === key.ref} aria-label={`${key.has_key ? "Replace" : "Add"} key ${hintLabel}`} onClick={() => setReplacing((current) => (current === key.ref ? null : key.ref))}>
                        {key.has_key ? "Replace key" : "Add key"}
                      </Button>
                    ) : null}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <IconButton size={28} label={`More actions for key ${hintLabel}`}>
                          <MoreHorizontal />
                        </IconButton>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem disabled={busy} onSelect={() => void handleRemoveKey(key, hintLabel)}>
                          Remove…
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {replacing === key.ref ? <ReplaceKeyForm name={secretNameOf(key.ref)!} label={`key ${hintLabel}`} onDone={() => setReplacing(null)} /> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="border-t-[0.5px] border-border py-2.5 pl-8 pr-3.5 text-footnote text-muted-foreground">
              No keys yet. Click Import keys to paste one or more keys.
            </p>
          )}

          {totalKeys > KEYS_PAGE_SIZE ? (
            <UnstyledButton
              type="button"
              onClick={() => setShowAll((current) => !current)}
              className="flex w-full items-center justify-between border-t-[0.5px] border-border py-2 pl-8 pr-3.5 text-left text-footnote text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <span>{showAll ? "Show fewer" : `Show all ${totalKeys} keys`}</span>
              {showAll ? <ChevronUp className="icon-sm shrink-0" aria-hidden /> : <ChevronDown className="icon-sm shrink-0" aria-hidden />}
            </UnstyledButton>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Satu baris kunci: nama + keterangan, "…abcd", lencana, lalu Add key (kolom tertutup sampai ditekan) atau menu ⋯ Replace/Test/Remove. Nilai tidak pernah ditampilkan; nama internal dan sumber .env hanya di Developer mode. */
function SecretRow({ secret }: { secret: SecretStatus }) {
  const queryClient = useQueryClient();
  const dev = useDeveloperMode();
  const [value, setValue] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const { busy, run } = useAction();
  const text = KEY_TEXT[secret.name] ?? { label: secret.label, hint: secret.known ? "" : `Custom key. Use secret:${secret.name} as a key reference.` };
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["secrets"] }),
      queryClient.invalidateQueries({ queryKey: ["setup-status"] }),
    ]);

  const test = useMutation({ mutationFn: () => secretsApi.test(secret.name), onSuccess: setResult });
  const hasMenu = secret.stored || secret.source !== "none";

  return (
    <li className="flex flex-col gap-2 border-t-[0.5px] border-border px-3.5 py-[9px] text-callout first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            {KEY_PROVIDER[secret.name] ? <ProviderLogo providerId={KEY_PROVIDER[secret.name]!} /> : <BrandLogo name={secret.name} />}
            {text.label}
          </span>
          {text.hint ? <span className="text-footnote text-muted-foreground">{text.hint}</span> : null}
        </div>
        {secret.source === "gui" && secret.last4 ? <span className="font-mono text-footnote text-muted-foreground">{`…${secret.last4}`}</span> : null}
        {statusBadge(secret)}
        {secret.stored && !secret.decryptable ? <Badge tone="bad">Cannot decrypt on this computer</Badge> : null}
        {dev ? <span className="font-mono text-footnote text-muted-foreground">{secret.name}</span> : null}
        {!secret.stored ? (
          <Button size={24} variant="secondary" aria-expanded={formOpen} aria-label={`Add key for ${text.label}`} onClick={() => setFormOpen((current) => !current)}>
            Add key
          </Button>
        ) : null}
        {hasMenu ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton size={28} label={`More actions for ${text.label}`}>
                <MoreHorizontal />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {secret.stored ? <DropdownMenuItem onSelect={() => setFormOpen(true)}>Replace</DropdownMenuItem> : null}
              <DropdownMenuItem disabled={test.isPending || secret.source === "none"} onSelect={() => test.mutate()}>
                Test
              </DropdownMenuItem>
              {secret.stored ? (
                <DropdownMenuItem
                  disabled={busy}
                  onSelect={async () => {
                    if (!(await confirmAction(`${text.label} stops working until you add a new key.`, { title: "Remove API key?", confirmLabel: "Remove", destructive: true }))) return;
                    if (await run(() => secretsApi.remove(secret.name), `${text.label} key removed`)) {
                      setResult(null);
                      await refresh();
                    }
                  }}
                >
                  Remove
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {formOpen ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!value.trim()) return;
            if (await run(() => secretsApi.save(secret.name, value.trim()), `${text.label} key saved`)) {
              setValue("");
              setResult(null);
              setFormOpen(false);
              await refresh();
            }
          }}
        >
          <input
            className={`${inputClass} min-w-0 flex-1`}
            type="password"
            autoComplete="off"
            placeholder={secret.stored ? "Enter a new key to replace it" : "Paste the API key"}
            aria-label={`${text.label} API key`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button size={24} type="submit" variant="secondary" disabled={busy || !value.trim()}>
            Save
          </Button>
          <Button size={24} type="button" variant="secondary" onClick={() => { setFormOpen(false); setValue(""); }}>
            Cancel
          </Button>
        </form>
      ) : null}
      {result ? (
        <p role="status" className={`text-body ${result.ok ? "text-success" : "text-destructive-text"}`}>
          {result.detail}
        </p>
      ) : null}
      {dev && secret.source === "env" ? <p className="text-footnote text-muted-foreground">Using {secret.env_name} from the .env file. A key saved here takes priority.</p> : null}
    </li>
  );
}

const SECRET_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

/** Kunci dengan nama bebas (mis. OpenRouter) untuk dipakai provider sebagai `secret:<nama>`. Tampil hanya di "Advanced". */
function AddSecretForm({ storage }: { storage?: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const { busy, run } = useAction();
  const nameValid = SECRET_NAME_PATTERN.test(name);
  return (
    <form
      aria-label="Add another key"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!nameValid || !value.trim()) return;
        if (await run(() => secretsApi.save(name, value.trim()), `Key ${name} saved`)) {
          setName("");
          setValue("");
          await Promise.all([queryClient.invalidateQueries({ queryKey: ["secrets"] }), queryClient.invalidateQueries({ queryKey: ["setup-status"] })]);
        }
      }}
    >
      <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">
        Add a key under a name of your choice, then enter secret:{name || "name"} as the key reference of a provider you add by hand. Use lowercase letters, digits and _ (for example openrouter_api_key).
      </p>
      <FormRow label="New key name" htmlFor="new-key-name">
        <input
          id="new-key-name"
          className={`${inputClass} font-mono`}
          autoComplete="off"
          spellCheck={false}
          placeholder="openrouter_api_key"
          aria-label="New key name"
          aria-invalid={name !== "" && !nameValid}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </FormRow>
      {name !== "" && !nameValid ? <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote text-destructive-text">Use lowercase letters, digits and _, starting with a letter (at most 64 characters).</p> : null}
      <FormRow label="New key value" htmlFor="new-key-value">
        <input id="new-key-value" className={inputClass} type="password" autoComplete="off" placeholder="Paste the API key" aria-label="New key value" value={value} onChange={(event) => setValue(event.target.value)} />
      </FormRow>
      <div className="flex items-center justify-between gap-2 border-t-[0.5px] border-border px-3.5 py-[9px]">
        <p className="text-footnote text-muted-foreground">{storage ? `Storage: ${storage}. Backups never include keys.` : "Backups never include keys."}</p>
        <Button size={24} type="submit" variant="secondary" disabled={busy || !nameValid || !value.trim()}>
          Add key
        </Button>
      </div>
    </form>
  );
}

export function KeysSection() {
  const dev = useDeveloperMode();
  const query = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list });
  const providersQuery = useQuery({ queryKey: ["providers"], queryFn: providersApi.list, retry: false });
  const [advanced, setAdvanced] = useState(false);
  const [openProviders, setOpenProviders] = useState<Record<string, boolean>>({});
  const [importingId, setImportingId] = useState<string | null>(null);
  const [mountedAtMs] = useState(() => Date.now());

  const allProviders = useMemo(() => providersQuery.data ?? [], [providersQuery.data]);
  const keyProviders = useMemo(() => allProviders.filter((provider) => !isLocalWithoutKeys(provider)), [allProviders]);
  const owned = useMemo(() => ownedSecretNames(keyProviders), [keyProviders]);
  const secrets = (query.data?.secrets ?? []).filter((secret) => !HIDDEN.has(secret.name));
  const importingProvider = importingId ? allProviders.find((provider) => provider.id === importingId) ?? null : null;
  const hasAnyRows = keyProviders.length > 0 || secrets.length > 0;

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="API keys">
        <p className="px-3.5 pb-2 text-footnote leading-[1.45] text-muted-foreground">Keys are encrypted on this computer and never shown again. {dev ? "The key saved here wins over the .env file and applies immediately." : "A key saved here applies immediately."}</p>
        <QueryState query={query}>
          {hasAnyRows ? (
            GROUPS.map((group) => {
              const providerRows = group === "AI models" ? keyProviders : [];
              const secretRows = secrets.filter((secret) => {
                if (groupOf(secret.name) !== group) return false;
                if (group === "AI models" && owned.has(secret.name)) return false;
                return true;
              });
              if (providerRows.length === 0 && secretRows.length === 0) return null;
              return (
                <div key={group} role="group" aria-label={group}>
                  <h3 className="border-t-[0.5px] border-border px-3.5 pb-1 pt-2.5 text-caption font-medium text-muted-foreground">{group}</h3>
                  <ul>
                    {providerRows.map((provider) => (
                      <ProviderKeysRow
                        key={provider.id}
                        provider={provider}
                        allProviders={allProviders}
                        open={Boolean(openProviders[provider.id])}
                        onToggle={() => setOpenProviders((current) => ({ ...current, [provider.id]: !current[provider.id] }))}
                        onOpenImport={(target) => setImportingId(target.id)}
                        fetchedAtMs={providersQuery.dataUpdatedAt || mountedAtMs}
                      />
                    ))}
                    {secretRows.map((secret) => (
                      <SecretRow key={secret.name} secret={secret} />
                    ))}
                  </ul>
                </div>
              );
            })
          ) : (
            <div className="border-t-[0.5px] border-border px-3.5 py-3">
              <EmptyState icon={KeyRound}>No keys yet. When you add a provider, its key is kept here.</EmptyState>
            </div>
          )}
          <div className="border-t-[0.5px] border-border px-3.5 py-2">
            <Button size={24} variant="secondary" aria-expanded={advanced} onClick={() => setAdvanced((current) => !current)}>
              Advanced
              {advanced ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            </Button>
          </div>
          {advanced ? <AddSecretForm storage={query.data?.storage} /> : null}
        </QueryState>
      </PaneCard>
      <KeyImportDialog
        provider={importingProvider}
        onClose={() => setImportingId(null)}
        onImported={(providerId) => setOpenProviders((current) => ({ ...current, [providerId]: true }))}
      />
    </div>
  );
}
