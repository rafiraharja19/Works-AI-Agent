import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/lib/confirm";
import { secretsApi, type SecretStatus } from "@/lib/settings-api";
import { Badge, FormRow, PaneCard, QueryState, inputClass, useAction } from "@/components/kit";
import { ChevronDown, ChevronUp, KeyRound, MoreHorizontal } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { EmptyState } from "@/components/ui/empty-state";

function statusBadge(secret: SecretStatus) {
  if (secret.source === "gui") return <Badge tone="good">Saved in the app</Badge>;
  if (secret.source === "env") return <Badge tone="warn">Set outside the app</Badge>;
  return <Badge>Not set</Badge>;
}

type KeyGroup = "AI models" | "Web search" | "Coding agents";

/** Kelompok per kegunaan (22.2-r). Token Telegram tidak tampil di sini; ia hanya ada di Settings › Remote (S-06). Nama lain (mis. kunci OpenRouter buatan sendiri) masuk AI models. */
const HIDDEN = new Set(["telegram_bot_token"]);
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
          <span className="text-foreground">{text.label}</span>
          {text.hint ? <span className="text-footnote text-muted-foreground">{text.hint}</span> : null}
        </div>
        {secret.source === "gui" && secret.last4 ? <span className="font-mono text-footnote text-muted-foreground">{`…${secret.last4}`}</span> : null}
        {statusBadge(secret)}
        {secret.stored && !secret.decryptable ? <Badge tone="bad">Cannot decrypt on this computer</Badge> : null}
        {dev ? <span className="font-mono text-footnote text-muted-foreground">{secret.name}</span> : null}
        {!secret.stored ? (
          <Button size="sm" variant="secondary" aria-expanded={formOpen} aria-label={`Add key for ${text.label}`} onClick={() => setFormOpen((current) => !current)}>
            Add key
          </Button>
        ) : null}
        {hasMenu ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton size="sm" label={`More actions for ${text.label}`}>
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
          <Button size="sm" type="submit" variant="secondary" disabled={busy || !value.trim()}>
            Save
          </Button>
          <Button size="sm" type="button" variant="secondary" onClick={() => { setFormOpen(false); setValue(""); }}>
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
        <Button size="sm" type="submit" variant="secondary" disabled={busy || !nameValid || !value.trim()}>
          Add key
        </Button>
      </div>
    </form>
  );
}

export function KeysSection() {
  const dev = useDeveloperMode();
  const query = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list });
  const [advanced, setAdvanced] = useState(false);
  const secrets = (query.data?.secrets ?? []).filter((secret) => !HIDDEN.has(secret.name));
  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="API keys">
        <p className="px-3.5 pb-2 text-footnote leading-[1.45] text-muted-foreground">Keys are encrypted on this computer and never shown again. {dev ? "The key saved here wins over the .env file and applies immediately." : "A key saved here applies immediately."}</p>
        <QueryState query={query}>
          {secrets.length > 0 ? (
            GROUPS.map((group) => {
              const rows = secrets.filter((secret) => groupOf(secret.name) === group);
              return rows.length > 0 ? (
                <div key={group} role="group" aria-label={group}>
                  <h3 className="border-t-[0.5px] border-border px-3.5 pb-1 pt-2.5 text-caption font-medium text-muted-foreground">{group}</h3>
                  <ul>{rows.map((secret) => <SecretRow key={secret.name} secret={secret} />)}</ul>
                </div>
              ) : null;
            })
          ) : (
            <div className="border-t-[0.5px] border-border px-3.5 py-3">
              <EmptyState icon={KeyRound}>No keys yet. When you add a provider, its key is kept here.</EmptyState>
            </div>
          )}
          <div className="border-t-[0.5px] border-border px-3.5 py-2">
            <Button size="sm" variant="secondary" aria-expanded={advanced} onClick={() => setAdvanced((current) => !current)}>
              Advanced
              {advanced ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            </Button>
          </div>
          {advanced ? <AddSecretForm storage={query.data?.storage} /> : null}
        </QueryState>
      </PaneCard>
    </div>
  );
}
