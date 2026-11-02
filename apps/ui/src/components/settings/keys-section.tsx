import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/lib/confirm";
import { secretsApi, type SecretStatus } from "@/lib/settings-api";
import { Badge, Card, QueryState, inputClass, useAction } from "@/components/kit";
import { KeyRound } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

function statusBadge(secret: SecretStatus) {
  if (secret.source === "gui") return <Badge tone="good">Saved in the app{secret.last4 ? ` · …${secret.last4}` : ""}</Badge>;
  if (secret.source === "env") return <Badge tone="warn">From .env</Badge>;
  return <Badge>Not set</Badge>;
}

function SecretRow({ secret }: { secret: SecretStatus }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState("");
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const { busy, run } = useAction();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["secrets"] }),
      queryClient.invalidateQueries({ queryKey: ["setup-status"] }),
    ]);

  const test = useMutation({ mutationFn: () => secretsApi.test(secret.name), onSuccess: setResult });

  return (
    <li className="flex flex-col gap-2 border-t border-border py-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-foreground">{secret.label}</span>
        {statusBadge(secret)}
        {secret.stored && !secret.decryptable ? <Badge tone="bad">Cannot decrypt on this computer</Badge> : null}
        <span className="ml-auto font-mono text-footnote text-muted-foreground">{secret.name}</span>
      </div>
      {secret.name === "groq_api_key" ? (
        <p className="text-footnote text-muted-foreground">Groq is used only after you add it as a provider under Models.</p>
      ) : null}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!value.trim()) return;
          if (await run(() => secretsApi.save(secret.name, value.trim()), `${secret.label} key saved`)) {
            setValue("");
            setResult(null);
            await refresh();
          }
        }}
      >
        <input
          className={`${inputClass} flex-1 basis-56`}
          type="password"
          autoComplete="off"
          placeholder={secret.stored ? "Enter a new key to replace it" : "Paste the API key"}
          aria-label={`${secret.label} API key`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={busy || !value.trim()}>
          Save
        </Button>
        <Button type="button" variant="secondary" disabled={test.isPending || secret.source === "none"} onClick={() => test.mutate()}>
          {test.isPending ? "Testing…" : "Test"}
        </Button>
        {secret.stored ? (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if (!(await confirmAction(`${secret.label} stops working until you add a new key.`, { title: "Remove API key?", confirmLabel: "Remove", destructive: true }))) return;
              if (await run(() => secretsApi.remove(secret.name), `${secret.label} key removed`)) {
                setResult(null);
                await refresh();
              }
            }}
          >
            Remove
          </Button>
        ) : null}
      </form>
      {result ? (
        <p role="status" className={`text-body ${result.ok ? "text-success" : "text-destructive-text"}`}>
          {result.detail}
        </p>
      ) : null}
      {secret.source === "env" ? <p className="text-footnote text-muted-foreground">Using {secret.env_name} from the .env file. A key saved here takes priority.</p> : null}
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
    <form
      className="mt-4 flex flex-col gap-2 border-t border-border pt-4"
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
      <span className="font-semibold text-foreground">Add another key</span>
      <p className="text-footnote text-muted-foreground">
        For a custom provider such as OpenRouter. Name it with lowercase letters, digits and _ (for example openrouter_api_key), then enter secret:{name || "name"} as the Key reference of the provider under Models.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          className={`${inputClass} basis-48 font-mono`}
          autoComplete="off"
          spellCheck={false}
          placeholder="openrouter_api_key"
          aria-label="New key name"
          aria-invalid={name !== "" && !nameValid}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          className={`${inputClass} flex-1 basis-56`}
          type="password"
          autoComplete="off"
          placeholder="Paste the API key"
          aria-label="New key value"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={busy || !nameValid || !value.trim()}>
          Add key
        </Button>
      </div>
      {name !== "" && !nameValid ? <p className="text-footnote text-destructive-text">Use lowercase letters, digits and _, starting with a letter (at most 64 characters).</p> : null}
    </form>
  );
}

export function KeysSection() {
  const query = useQuery({ queryKey: ["secrets"], queryFn: secretsApi.list });
  return (
    <Card title="API keys" description="Keys are encrypted on this computer and are never shown again. The key saved here wins over the .env file and applies immediately.">
      <QueryState query={query}>
        {query.data && query.data.secrets.length > 0 ? (
          <>
            <ul>{query.data.secrets.map((secret) => <SecretRow key={secret.name} secret={secret} />)}</ul>
            <p className="mt-3 text-footnote text-muted-foreground">Storage: {query.data.storage}. Backups never include keys.</p>
          </>
        ) : (
          <EmptyState icon={KeyRound}>No keys known.</EmptyState>
        )}
      </QueryState>
      <AddSecretForm />
    </Card>
  );
}
