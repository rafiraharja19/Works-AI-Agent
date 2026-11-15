import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/lib/confirm";
import { secretsApi, type SecretStatus } from "@/lib/settings-api";
import { Badge, FormRow, PaneCard, QueryState, inputClass, useAction } from "@/components/kit";
import { KeyRound, MoreHorizontal } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useDeveloperMode } from "@/components/settings/diagnostics-section";
import { EmptyState } from "@/components/ui/empty-state";

function statusBadge(secret: SecretStatus) {
  if (secret.source === "gui") return <Badge tone="good">Saved in the app</Badge>;
  if (secret.source === "env") return <Badge tone="warn">Set outside the app</Badge>;
  return <Badge>Not set</Badge>;
}

/** Satu baris kunci (14c): nama, nilai tersamar "…abcd", menu ⋯ Replace/Test/Remove. Nilai tidak pernah ditampilkan; nama internal dan sumber .env hanya di Developer mode. */
function SecretRow({ secret }: { secret: SecretStatus }) {
  const queryClient = useQueryClient();
  const dev = useDeveloperMode();
  const [value, setValue] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const { busy, run } = useAction();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["secrets"] }),
      queryClient.invalidateQueries({ queryKey: ["setup-status"] }),
    ]);

  const test = useMutation({ mutationFn: () => secretsApi.test(secret.name), onSuccess: setResult });

  return (
    <li className="flex flex-col gap-2 border-t-[0.5px] border-border px-3.5 py-[9px] text-callout first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-foreground">{secret.label}</span>
        {statusBadge(secret)}
        {secret.source === "gui" && secret.last4 ? <span className="font-mono text-footnote text-muted-foreground">{`…${secret.last4}`}</span> : null}
        {secret.stored && !secret.decryptable ? <Badge tone="bad">Cannot decrypt on this computer</Badge> : null}
        {dev ? <span className="ml-auto font-mono text-footnote text-muted-foreground">{secret.name}</span> : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton className={dev ? undefined : "ml-auto"} size="sm" label={`More actions for ${secret.label}`}>
              <MoreHorizontal />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {secret.stored ? <DropdownMenuItem onSelect={() => setReplacing(true)}>Replace</DropdownMenuItem> : null}
            <DropdownMenuItem disabled={test.isPending || secret.source === "none"} onSelect={() => test.mutate()}>
              Test
            </DropdownMenuItem>
            {secret.stored ? (
              <DropdownMenuItem
                disabled={busy}
                onSelect={async () => {
                  if (!(await confirmAction(`${secret.label} stops working until you add a new key.`, { title: "Remove API key?", confirmLabel: "Remove", destructive: true }))) return;
                  if (await run(() => secretsApi.remove(secret.name), `${secret.label} key removed`)) {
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
      </div>
      {secret.name === "groq_api_key" ? (
        <p className="text-footnote text-muted-foreground">Groq is used only after you add it as a provider under Models.</p>
      ) : null}
      {replacing || !secret.stored ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!value.trim()) return;
            if (await run(() => secretsApi.save(secret.name, value.trim()), `${secret.label} key saved`)) {
              setValue("");
              setResult(null);
              setReplacing(false);
              await refresh();
            }
          }}
        >
          <input
            className={`${inputClass} min-w-0 flex-1`}
            type="password"
            autoComplete="off"
            placeholder={secret.stored ? "Enter a new key to replace it" : "Paste the API key"}
            aria-label={`${secret.label} API key`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button size="sm" type="submit" variant="secondary" disabled={busy || !value.trim()}>
            Save
          </Button>
          {replacing ? (
            <Button size="sm" type="button" variant="secondary" onClick={() => { setReplacing(false); setValue(""); }}>
              Cancel
            </Button>
          ) : null}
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

/** Kunci dengan nama bebas (mis. OpenRouter) untuk dipakai provider sebagai `secret:<nama>`. */
function AddSecretForm() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const { busy, run } = useAction();
  const nameValid = SECRET_NAME_PATTERN.test(name);
  return (
    <>
      <PaneCard title="Add another key">
        <form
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
            For a custom provider such as OpenRouter. Name it with lowercase letters, digits and _ (for example openrouter_api_key), then enter secret:{name || "name"} as the Key reference of the provider under Models.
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
          <div className="flex justify-end border-t-[0.5px] border-border px-3.5 py-[9px]">
            <Button size="sm" type="submit" variant="secondary" disabled={busy || !nameValid || !value.trim()}>
              Add key
            </Button>
          </div>
        </form>
      </PaneCard>
    </>
  );
}

export function KeysSection() {
  const dev = useDeveloperMode();
  const query = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list });
  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="API keys">
        <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">Keys are encrypted on this computer and are never shown again. {dev ? "The key saved here wins over the .env file and applies immediately." : "A key saved here applies immediately."}</p>
        <QueryState query={query}>
          {query.data && query.data.secrets.length > 0 ? (
            <>
              <ul>{query.data.secrets.map((secret) => <SecretRow key={secret.name} secret={secret} />)}</ul>
              <p className="border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote text-muted-foreground">Storage: {query.data.storage}. Backups never include keys.</p>
            </>
          ) : (
            <div className="border-t-[0.5px] border-border px-3.5 py-3">
              <EmptyState icon={KeyRound}>No keys known.</EmptyState>
            </div>
          )}
        </QueryState>
      </PaneCard>
      <AddSecretForm />
    </div>
  );
}
