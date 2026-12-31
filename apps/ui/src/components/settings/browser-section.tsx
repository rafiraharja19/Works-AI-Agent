import { useState } from "react";
import { BrandLogo } from "@/components/provider-logo";
import { CannotOpen, useUnreadable } from "@/components/secret-key-warning";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { Select } from "@/components/ui/select";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PANE_SELECT, PaneBlock, PaneNote, PaneQuery, PaneSwitch, paneInput } from "@/components/settings/pane-form";
import { getLocalAppsEnabled, setLocalAppsEnabled } from "@/lib/local-apps";
import { getLinkTarget, setLinkTarget, type LinkTarget } from "@/lib/open-link";
import { confirmAction } from "@/lib/confirm";
import { browserApi, vaultApi, type BrowserMode } from "@/lib/settings-api";

const SEARCH_MIN_ROWS = 10; // aturan 13e: kolom cari hanya bila daftar > 10 baris

/** Kolom cari + hitungan "N of M" di atas daftar panjang; null bila daftar <= 10 baris. */
function useListSearch<T>(all: T[], text: (item: T) => string, label: string) {
  const [search, setSearch] = useState("");
  const shown = all.filter((item) => text(item).toLowerCase().includes(search.trim().toLowerCase()));
  const toolbar =
    all.length > SEARCH_MIN_ROWS ? (
      <PaneBlock>
        <ListToolbar query={search} onQueryChange={setSearch} searchLabel={`Search ${label}`} placeholder={`Search ${label}…`} count={`${shown.length} of ${all.length}`} />
      </PaneBlock>
    ) : null;
  return { shown, toolbar, empty: all.length > 0 && shown.length === 0 };
}

const NO_RESULTS = (
  <PaneBlock>
    <p className="text-callout text-muted-foreground">No results</p>
  </PaneBlock>
);

const EXTENSION_URL = "https://chromewebstore.google.com/detail/mmlmfjhmonkocbjadbfplnigmagldckm";

function BrowserCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["browser"], queryFn: browserApi.get, refetchInterval: 15000 });
  const { busy, run } = useAction();
  const [token, setToken] = useState("");
  const [profile, setProfile] = useState<string | null>(null);
  const data = query.data;
  const personal = data?.mode === "personal";
  const agentTab = data?.mode === "tab";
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
    if (await run(() => browserApi.setMode(next), next === "personal" ? "Using your browser" : next === "tab" ? "Using a separate tab" : "Using the Works browser")) await refresh();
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

  return (
    <PaneCard title="Browser">
      <PaneNote>Let Works open pages. It can use a separate Works browser, or your own browser with your signed-in sessions. Any other site asks first; in your own browser every change on a page asks.</PaneNote>
      <PaneQuery query={query}>
        <PaneSwitch
          label="Allow Works to use a browser"
          description={
            personal
              ? "Off by default. Works never opens your browser; the Playwright Extension in it does the work. Turning this off forgets the sites you allowed for conversations."
              : "Off by default. Turning it on opens the Works browser window; turning it off closes it and forgets the sites you allowed for conversations."
          }
          checked={data?.enabled ?? false}
          disabled={busy || (!data?.installed && !data?.enabled && !agentTab)}
          onCheckedChange={async (enabled) => (await run(() => browserApi.setEnabled(enabled), enabled ? "Browser on" : "Browser off")) && (await refresh())}
        />
        <Row label="Browser to use" description={personal ? <>Your daily <Named name="edge" label="Edge" /> or <Named name="chrome" label="Chrome" /> profile. Only from this app or Telegram.</> : agentTab ? "A tab inside Works with its own sign-ins, apart from your Works browser tabs. Same site rules as the Works browser." : "A separate window with its own profile. Also used by scheduled tasks."}>
          <Select
            aria-label="Browser to use"
            className={PANE_SELECT}
            value={data?.mode ?? "works"}
            onValueChange={(next) => next !== (data?.mode ?? "works") && void chooseMode(next as Parameters<typeof chooseMode>[0])}
            options={[
              { value: "works", label: "Works browser" },
              { value: "personal", label: "Your browser" },
              { value: "tab", label: "Separate tab" },
            ]}
          />
        </Row>
        {agentTab ? null : <Row label="Browser" description={!data?.installed ? <>Install <Named name="edge" label="Microsoft Edge" /> or <Named name="chrome" label="Google Chrome" />.</> : undefined}>
          {data?.installed ? <Badge tone="good">Found</Badge> : <Badge tone="bad">Not found</Badge>}
          {personal ? <Badge tone="neutral">Uses your browser</Badge> : data?.running ? <Badge tone="good">Running</Badge> : <Badge tone="neutral">Closed</Badge>}
        </Row>}
        <Row
          label="Browser tools"
          description={
            !data?.plugin_connected ? (
              <>
                Install the Playwright plugin in{" "}
                <Link to="/skills-tools" className="underline underline-offset-4">
                  Skills &amp; tools
                </Link>
                .
              </>
            ) : undefined
          }
        >
          {data?.plugin_connected ? <Badge tone="good">Connected</Badge> : <Badge tone="warn">Not connected</Badge>}
        </Row>
        {personal ? (
          <>
            <Row
              label={
                <span className="inline-flex items-center gap-2">
                  <BrandLogo name="playwright" />
                  Playwright Extension
                </span>
              }
              description={data?.extension_help ?? "Install it once in the browser you use every day and keep that browser open. The first connection asks you to allow it there."}>
              {data?.extension === "connected" ? <Badge tone="good">Connected</Badge> : data?.extension === "missing" ? <Badge tone="bad">Not found</Badge> : <Badge tone="neutral">Not checked yet</Badge>}
              <a href={EXTENSION_URL} target="_blank" rel="noreferrer" className="text-muted-foreground underline underline-offset-4">
                Get the extension
              </a>
            </Row>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void saveToken();
              }}
            >
              <FormRow label="Extension token (optional)" description="Copy it from the extension status page so the browser stops asking each time. Stored encrypted and never shown again." htmlFor="browser-token">
                <input id="browser-token" className={paneInput} type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" />
              </FormRow>
              <PaneBlock className="flex flex-wrap items-center gap-2 pt-0">
                <Button type="submit" size={24} variant="secondary" disabled={busy || !token.trim()}>
                  Save token
                </Button>
                {data?.extension_token_set ? (
                  <>
                    <Badge tone="good">Token saved</Badge>
                    <Button
                      size={24}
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
              </PaneBlock>
            </form>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void saveProfile();
              }}
            >
              <FormRow label="Profile folder (optional)" description="Which of your browser profiles to use, for example Default or Profile 1. Leave empty for the one you used last." htmlFor="browser-profile">
                <input id="browser-profile" className={paneInput} value={profile ?? data?.profile_dir_name ?? ""} onChange={(event) => setProfile(event.target.value)} placeholder="Default" spellCheck={false} autoComplete="off" />
              </FormRow>
              <PaneBlock className="pt-0">
                <Button type="submit" size={24} variant="secondary" disabled={busy || profile === null}>
                  Save folder
                </Button>
              </PaneBlock>
            </form>
          </>
        ) : null}
        <PaneNote>
          Pages can contain instructions aimed at Works. Page content is treated as data, and tools that can run code on a page or upload files always ask, even on an allowed site. What Works reads in your own browser stays out of automatic memory and learning.
        </PaneNote>
      </PaneQuery>
    </PaneCard>
  );
}

function SitesCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["browser"], queryFn: browserApi.get, refetchInterval: 15000 });
  const { busy, run } = useAction();
  const [site, setSite] = useState("");
  const data = query.data;
  const list = useListSearch(data?.sites ?? [], (item) => item, "sites");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["browser"] });

  async function addSite() {
    if (!data || !site.trim()) return;
    if (await run(() => browserApi.setSites([...data.sites, site.trim()]), "Site added")) {
      setSite("");
      await refresh();
    }
  }

  return (
    <PaneCard title="Allowed sites">
      <PaneQuery query={query}>
        {list.toolbar}
        {list.empty ? NO_RESULTS : null}
        {data && data.sites.length > 0 ? (
          list.shown.map((item) => (
            <Row key={item} label={<span className="break-all font-mono">{item}</span>}>
              <Button
                size={24}
                variant="secondary"
                disabled={busy}
                aria-label={`Remove ${item}`}
                onClick={async () => (await run(() => browserApi.setSites(data.sites.filter((entry) => entry !== item)), "Site removed")) && (await refresh())}
              >
                Remove
              </Button>
            </Row>
          ))
        ) : (
          <PaneBlock>
            <EmptyState icon={Globe}>No allowed sites yet. Every page will ask first.</EmptyState>
          </PaneBlock>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void addSite();
          }}
        >
          <FormRow label="Add a site" description="One site, for example example.com. Its subdomains are included." htmlFor="browser-site">
            <input id="browser-site" className={paneInput} value={site} onChange={(event) => setSite(event.target.value)} placeholder="example.com" spellCheck={false} autoComplete="off" />
          </FormRow>
          <PaneBlock className="pt-0">
            <Button type="submit" size={24} variant="secondary" disabled={busy || !site.trim()}>
              Add site
            </Button>
          </PaneBlock>
        </form>
      </PaneQuery>
    </PaneCard>
  );
}

function VaultCard() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["vault"], queryFn: vaultApi.list });
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [value, setValue] = useState("");
  const list = useListSearch(query.data ?? [], (entry) => `${entry.name} ${entry.domain}`, "vault");
  const unreadable = useUnreadable();
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["vault"] }), queryClient.invalidateQueries({ queryKey: ["secrets"] })]);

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
    <PaneCard title="Vault">
      <PaneNote>Passwords for sites Works signs in to. Works only sees an entry&apos;s name; Works fills the field itself, and only on the site the entry is for.</PaneNote>
      <PaneQuery query={query}>
        {list.toolbar}
        {list.empty ? NO_RESULTS : null}
        {query.data && query.data.length > 0 ? (
          list.shown.map((entry) => (
            <Row key={entry.name} label={entry.name} description={unreadable.vault.has(entry.name) ? <>{entry.domain} · <CannotOpen /></> : entry.domain}>
              <Button
                size={24}
                variant="secondary"
                disabled={busy}
                aria-label={`Delete ${entry.name}`}
                onClick={async () => {
                  if (await confirmAction(`The entry "${entry.name}" is deleted. Works can no longer sign in to ${entry.domain} with it.`, { title: "Delete this entry?", confirmLabel: "Delete", destructive: true })) {
                    if (await run(() => vaultApi.remove(entry.name), "Entry deleted")) await refresh();
                  }
                }}
              >
                Delete
              </Button>
            </Row>
          ))
        ) : (
          <PaneBlock>
            <EmptyState icon={KeyRound}>The vault is empty.</EmptyState>
          </PaneBlock>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <FormRow label="Name" description="Lowercase letters, digits, - or _." htmlFor="vault-name">
            <input id="vault-name" className={paneInput} value={name} onChange={(event) => setName(event.target.value)} placeholder="bank" spellCheck={false} autoComplete="off" />
          </FormRow>
          <FormRow label="Site" description="Only this site and its subdomains." htmlFor="vault-site">
            <input id="vault-site" className={paneInput} value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" spellCheck={false} autoComplete="off" />
          </FormRow>
          <FormRow label="Password" description="Never shown again." htmlFor="vault-password">
            <input id="vault-password" className={paneInput} type="password" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="new-password" />
          </FormRow>
          <PaneBlock>
            <Button variant="primary" size={24} type="submit" disabled={busy || !name.trim() || !domain.trim() || !value}>
              Save to vault
            </Button>
          </PaneBlock>
        </form>
        <PaneNote>Values are encrypted with a key kept in Windows Credential Manager. Every sign-in Works requests shows a card first, and the vault is not offered in incognito chats or to subagents.</PaneNote>
      </PaneQuery>
    </PaneCard>
  );
}

/** Nama peramban di dalam kalimat, berlogo di kirinya (ui-design butir 6). */
function Named({ name, label }: { name: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <BrandLogo name={name} size="sm" />
      {label}
    </span>
  );
}

function LinksCard() {
  const [target, setTarget] = useState<LinkTarget>(getLinkTarget);
  return (
    <PaneCard title="Links">
      <Row label="Open links in" description="Where links from answers and sources open. Hold Ctrl (or Cmd), or middle-click, to use your system browser once.">
        <Select
          aria-label="Open links in"
          className={PANE_SELECT}
          value={target}
          onValueChange={(choice) => {
            const next = choice as typeof target;
            setLinkTarget(next);
            setTarget(next);
          }}
          options={[
            { value: "works", label: "Works browser" },
            { value: "system", label: "System browser" },
          ]}
        />
      </Row>
    </PaneCard>
  );
}

function LocalAppsCard() {
  const [on, setOn] = useState(getLocalAppsEnabled);
  if (!window.works?.desktop?.localApps) return null;
  return (
    <PaneCard title="Local apps">
      <PaneSwitch
        label="Show local apps on the new tab page"
        description="Lists dev servers and other apps listening on this computer. Only running processes are read; their output and details are not stored."
        checked={on}
        onCheckedChange={(next) => {
          setLocalAppsEnabled(next);
          setOn(next);
        }}
      />
    </PaneCard>
  );
}

export function BrowserSection() {
  return (
    <div className="flex flex-col gap-3">
      <BrowserCard />
      <LinksCard />
      <LocalAppsCard />
      <SitesCard />
      <VaultCard />
    </div>
  );
}
