import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge, Card, Checkbox, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { confirmAction } from "@/lib/confirm";
import { browserApi, vaultApi } from "@/lib/settings-api";

function BrowserCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["browser"], queryFn: browserApi.get, refetchInterval: 15000 });
  const { busy, run } = useAction();
  const [site, setSite] = useState("");
  const data = query.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["browser"] });

  async function addSite() {
    if (!data || !site.trim()) return;
    if (await run(() => browserApi.setSites([...data.sites, site.trim()]), "Site added")) {
      setSite("");
      await refresh();
    }
  }

  return (
    <Card
      title="Browser"
      description="Let the assistant open pages in a separate Edge or Chrome window that uses its own profile, not your everyday one. Sites on the list open without asking; any other site asks first."
    >
      <QueryState query={query}>
        <Checkbox
          label="Allow the assistant to use a browser"
          checked={data?.enabled ?? false}
          disabled={busy || (!data?.installed && !data?.enabled)}
          onChange={async (enabled) => (await run(() => browserApi.setEnabled(enabled), enabled ? "Browser on" : "Browser off")) && (await refresh())}
        />
        <p className="mb-4 text-xs text-muted-foreground">Off by default. Turning it on opens the browser window; turning it off closes it and forgets one-time site approvals.</p>
        <dl className="grid gap-x-4 gap-y-2 border-t border-border pt-4 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Browser</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {data?.installed ? <Badge tone="good">Found</Badge> : <Badge tone="bad">Not found</Badge>}
            {data?.running ? <Badge tone="good">Running</Badge> : <Badge tone="neutral">Closed</Badge>}
            {!data?.installed ? <span className="text-muted-foreground">Install Microsoft Edge or Google Chrome.</span> : null}
          </dd>
          <dt className="text-muted-foreground">Browser tools</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {data?.plugin_connected ? <Badge tone="good">Connected</Badge> : <Badge tone="warn">Not connected</Badge>}
            {!data?.plugin_connected ? (
              <span className="text-muted-foreground">
                Install the Playwright plugin in{" "}
                <Link to="/settings" search={{ section: "plugins" }} className="underline underline-offset-4">
                  Plugins &amp; skills
                </Link>
                .
              </span>
            ) : null}
          </dd>
        </dl>
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="mb-2 text-sm font-medium">Allowed sites</h3>
          {data && data.sites.length > 0 ? (
            <ul className="mb-3 divide-y divide-border">
              {data.sites.map((item) => (
                <li key={item} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 break-all font-mono">{item}</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    aria-label={`Remove ${item}`}
                    onClick={async () => (await run(() => browserApi.setSites(data.sites.filter((entry) => entry !== item)), "Site removed")) && (await refresh())}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Globe}>No allowed sites yet. Every page will ask first.</EmptyState>
          )}
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void addSite();
            }}
          >
            <Field label="Add a site" hint="One site, for example example.com. Its subdomains are included." className="min-w-56 flex-1">
              <input className={inputClass} value={site} onChange={(event) => setSite(event.target.value)} placeholder="example.com" spellCheck={false} autoComplete="off" />
            </Field>
            <Button type="submit" size="sm" variant="secondary" disabled={busy || !site.trim()}>
              Add site
            </Button>
          </form>
        </div>
        <p className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">
          Pages can contain instructions aimed at the assistant. Page content is treated as data, and tools that can run code on a page or upload files always ask, even on an allowed site.
        </p>
      </QueryState>
    </Card>
  );
}

function VaultCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["vault"], queryFn: vaultApi.list });
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [value, setValue] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["vault"] });

  async function save() {
    const saved = await run(() => vaultApi.put(name.trim(), domain.trim(), value), "Saved to the vault");
    setValue(""); // nilai tidak disimpan di state setelah dikirim, berhasil atau gagal
    if (saved) {
      setName("");
      setDomain("");
      await refresh();
    }
  }

  return (
    <Card
      title="Vault"
      description="Passwords for sites the assistant signs in to. The assistant only sees an entry's name; Works fills the field itself, and only on the site the entry is for."
    >
      <QueryState query={query}>
        {query.data && query.data.length > 0 ? (
          <ul className="mb-4 divide-y divide-border">
            {query.data.map((entry) => (
              <li key={entry.name} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-medium">{entry.name}</span>
                <span className="min-w-0 flex-1 break-all text-muted-foreground">{entry.domain}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Delete ${entry.name}`}
                  onClick={async () => {
                    if (await confirmAction(`The entry "${entry.name}" is deleted. The assistant can no longer sign in to ${entry.domain} with it.`, { title: "Delete this entry?", confirmLabel: "Delete", destructive: true })) {
                      if (await run(() => vaultApi.remove(entry.name), "Entry deleted")) await refresh();
                    }
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mb-4">
            <EmptyState icon={KeyRound}>The vault is empty.</EmptyState>
          </div>
        )}
        <form
          className="grid gap-3 border-t border-border pt-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Field label="Name" hint="Lowercase letters, digits, - or _.">
            <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="bank" spellCheck={false} autoComplete="off" />
          </Field>
          <Field label="Site" hint="Only this site and its subdomains.">
            <input className={inputClass} value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" spellCheck={false} autoComplete="off" />
          </Field>
          <Field label="Password" hint="Never shown again.">
            <input className={inputClass} type="password" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="new-password" />
          </Field>
          <div className="sm:col-span-3">
            <Button type="submit" disabled={busy || !name.trim() || !domain.trim() || !value}>
              Save to vault
            </Button>
          </div>
        </form>
        <p className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">
          Values are encrypted with a key kept in Windows Credential Manager. Every sign-in the assistant requests shows a card first, and the vault is not offered in private chats or to subagents.
        </p>
      </QueryState>
    </Card>
  );
}

export function BrowserSection() {
  return (
    <div className="space-y-4">
      <BrowserCard />
      <VaultCard />
    </div>
  );
}
