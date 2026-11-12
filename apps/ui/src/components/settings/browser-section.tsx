import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Badge, Card, Field, QueryState, inputClass, useAction } from "@/components/kit";
import { SwitchRow } from "@/components/ui/switch";
import { confirmAction } from "@/lib/confirm";
import { browserApi, vaultApi, type BrowserMode } from "@/lib/settings-api";

const EXTENSION_URL = "https://chromewebstore.google.com/detail/mmlmfjhmonkocbjadbfplnigmagldckm";

function BrowserCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["browser"], queryFn: browserApi.get, refetchInterval: 15000 });
  const { busy, run } = useAction();
  const [site, setSite] = useState("");
  const [token, setToken] = useState("");
  const [profile, setProfile] = useState<string | null>(null);
  const data = query.data;
  const personal = data?.mode === "personal";
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["browser"] });

  async function chooseMode(next: BrowserMode) {
    if (!data || next === data.mode) return;
    if (next === "personal") {
      const ok = await confirmAction(
        "Works will use the browser you use every day, with your signed-in sessions, through the Playwright Extension. Every change on a page asks for your approval. Works never starts that browser, opens a debugging port, copies your profile, or reads your cookies. The Works browser window closes while this is on.",
        { title: "Use your own browser?", confirmLabel: "Switch" },
      );
      if (!ok) return;
    }
    if (await run(() => browserApi.setMode(next), next === "personal" ? "Using your browser" : "Using the Works browser")) await refresh();
  }

  async function saveToken() {
    const saved = await run(() => browserApi.setToken(token.trim()), "Token saved");
    setToken(""); // nilai tidak disimpan di state setelah dikirim, berhasil atau gagal
    if (saved) await refresh();
  }

  async function saveProfile() {
    if (profile === null) return;
    if (await run(() => browserApi.setProfile(profile.trim()), "Profile folder saved")) {
      setProfile(null);
      await refresh();
    }
  }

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
      description="Let the assistant open pages. It can use a separate Works browser, or your own browser with your signed-in sessions. Any other site asks first; in your own browser every change on a page asks."
    >
      <QueryState query={query}>
        <SwitchRow
          label="Allow the assistant to use a browser"
          checked={data?.enabled ?? false}
          disabled={busy || (!data?.installed && !data?.enabled)}
          onCheckedChange={async (enabled) => (await run(() => browserApi.setEnabled(enabled), enabled ? "Browser on" : "Browser off")) && (await refresh())}
        />
        <p className="mb-4 text-footnote text-muted-foreground">
          {personal
            ? "Off by default. Works never opens your browser; the Playwright Extension in it does the work. Turning this off forgets the sites you allowed for conversations."
            : "Off by default. Turning it on opens the Works browser window; turning it off closes it and forgets the sites you allowed for conversations."}
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <SegmentedControl
            label="Browser to use"
            value={data?.mode ?? "works"}
            onChange={(next) => void chooseMode(next)}
            options={[
              { value: "works", label: "Works browser" },
              { value: "personal", label: "Your browser" },
            ]}
          />
          <p className="min-w-0 flex-1 text-footnote text-muted-foreground">
            {personal ? "Your daily Edge or Chrome profile. Only from this app or Telegram." : "A separate window with its own profile. Also used by scheduled tasks."}
          </p>
        </div>
        <dl className="grid gap-x-4 gap-y-2 border-t border-border pt-4 text-body sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Browser</dt>
          <dd className="flex flex-wrap items-center gap-2">
            {data?.installed ? <Badge tone="good">Found</Badge> : <Badge tone="bad">Not found</Badge>}
            {personal ? <Badge tone="neutral">Uses your browser</Badge> : data?.running ? <Badge tone="good">Running</Badge> : <Badge tone="neutral">Closed</Badge>}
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
        {personal ? (
          <div className="mt-4 space-y-3 border-t border-border pt-4">
            <h3 className="text-body font-semibold">Your browser</h3>
            <dl className="grid gap-x-4 gap-y-2 text-body sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">Playwright Extension</dt>
              <dd className="flex flex-wrap items-center gap-2">
                {data?.extension === "connected" ? <Badge tone="good">Connected</Badge> : data?.extension === "missing" ? <Badge tone="bad">Not found</Badge> : <Badge tone="neutral">Not checked yet</Badge>}
                <a href={EXTENSION_URL} target="_blank" rel="noreferrer" className="text-muted-foreground underline underline-offset-4">
                  Get the extension
                </a>
              </dd>
            </dl>
            <p className="text-footnote text-muted-foreground">
              {data?.extension_help ?? "Install it once in the browser you use every day and keep that browser open. The first connection asks you to allow it there."}
            </p>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void saveToken();
              }}
            >
              <Field label="Extension token (optional)" hint="Copy it from the extension status page so the browser stops asking each time. Stored encrypted and never shown again." className="min-w-56 flex-1">
                <input className={inputClass} type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" />
              </Field>
              <Button type="submit" size="sm" variant="secondary" disabled={busy || !token.trim()}>
                Save token
              </Button>
              {data?.extension_token_set ? (
                <>
                  <Badge tone="good">Token saved</Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={async () => {
                      if (await confirmAction("Works forgets the token. The browser asks you to allow each new connection again.", { title: "Remove the extension token?", confirmLabel: "Remove" })) {
                        if (await run(() => browserApi.clearToken(), "Token removed")) await refresh();
                      }
                    }}
                  >
                    Remove token
                  </Button>
                </>
              ) : null}
            </form>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void saveProfile();
              }}
            >
              <Field label="Profile folder (optional)" hint="Which of your browser profiles to use, for example Default or Profile 1. Leave empty for the one you used last." className="min-w-56 flex-1">
                <input className={inputClass} value={profile ?? data?.profile_dir_name ?? ""} onChange={(event) => setProfile(event.target.value)} placeholder="Default" spellCheck={false} autoComplete="off" />
              </Field>
              <Button type="submit" size="sm" variant="secondary" disabled={busy || profile === null}>
                Save folder
              </Button>
            </form>
          </div>
        ) : null}
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="mb-2 text-body font-semibold">Allowed sites</h3>
          {data && data.sites.length > 0 ? (
            <ul className="mb-3 divide-y divide-border">
              {data.sites.map((item) => (
                <li key={item} className="flex items-center gap-2 py-1.5 text-body">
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
        <p className="mt-4 border-t border-border pt-4 text-footnote text-muted-foreground">
          Pages can contain instructions aimed at the assistant. Page content is treated as data, and tools that can run code on a page or upload files always ask, even on an allowed site. What the assistant reads in your own browser stays out of automatic memory and learning.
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
              <li key={entry.name} className="flex flex-wrap items-center gap-2 py-2 text-body">
                <span className="font-semibold">{entry.name}</span>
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
        <p className="mt-4 border-t border-border pt-4 text-footnote text-muted-foreground">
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
