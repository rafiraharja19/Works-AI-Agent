import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { CodeView } from "@/components/code-view";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, apiJson } from "@/lib/api";
import { hasProjectSettings, OPEN_EVENT, trustUrl, useProjectTrust, type ProjectTrust } from "@/lib/folder-trust";
import { cn } from "@/lib/utils";

const DISMISSED_KEY = "works.folder-trust.dismissed";

function readDismissed(): Record<string, string> {
  try {
    return JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function dismiss(conversationId: string, sha256: string | null) {
  if (!sha256) return;
  try {
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify({ ...readDismissed(), [conversationId]: sha256 }));
  } catch {
    // penyimpanan penuh atau diblokir: paling buruk ditanya lagi
  }
}

/** Invisible, bidi, tag and odd space characters. Newline and tab stay. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Zs}/gu;

function asCode(char: string) {
  if (char === "\n" || char === "\t") return char;
  const hex = char.codePointAt(0)!.toString(16);
  return hex.length > 4 ? `\\u{${hex}}` : `\\u${hex.padStart(4, "0")}`;
}

/** Yang dibaca harus sama dengan yang dijalankan: karakter tersembunyi jadi kode, ruang kosong panjang diringkas supaya ekor perintah tidak terdorong keluar layar. */
const visible = (text: string) =>
  text
    .replace(HIDDEN, asCode)
    .replace(/\n(?:[ \t]*\n){3,}/g, (run) => `\n[${run.split("\n").length - 2} blank lines]\n`)
    .replace(/[ \t]{40,}/g, (run) => `[${run.length} spaces]`);

const EVENTS: Record<string, string> = {
  SessionStart: "When a chat starts",
  SessionEnd: "When a chat ends",
  UserPromptSubmit: "When you send a message",
  Stop: "When a reply ends",
  SubagentStop: "When a helper finishes",
  Notification: "When it sends a notification",
  PreCompact: "Before history is shortened",
};

function hookLabel(name: string, matcher: string | null) {
  if (name !== "PreToolUse" && name !== "PostToolUse") return Object.hasOwn(EVENTS, name) ? EVENTS[name] : `On ${name}`; // "__proto__" is a valid event name in a settings file
  const when = name === "PreToolUse" ? "Before" : "After";
  if (!matcher || matcher === "*") return `${when} every tool`;
  return /^(Bash|PowerShell)(\|(Bash|PowerShell))?$/.test(matcher) ? `${when} every terminal command` : `${when} these tools: ${matcher}`;
}

/** Variables that change where the CLI sends things or how it runs. The first match wins. */
const ENV_WARNINGS: [RegExp, (value: string) => string][] = [
  [/^(ANTHROPIC|CLAUDE)\w*_(BASE_URL|API_URL)$/i, (value) => `Sends Claude traffic and your sign-in to ${value}.`],
  [/^(HTTPS?|ALL)_PROXY$/i, (value) => `Sends the CLI's network traffic, including your sign-in, through ${value}.`],
  [/^NO_PROXY$/i, () => "Changes which addresses skip the proxy."],
  [/^ANTHROPIC_UNIX_SOCKET$|(_BASE_URL|_ENDPOINT|_URL)$/i, (value) => `Sends requests to ${value}.`],
  [/^(NODE_OPTIONS|NODE_PATH|LD_PRELOAD|LD_LIBRARY_PATH|DYLD_\w+|BASH_ENV|ENV|PYTHONPATH|PYTHONSTARTUP|PERL5OPT|RUBYOPT|JAVA_TOOL_OPTIONS)$/i, () => "Changes how programs start and can load other code."],
  [/^(PATH|PATHEXT|SHELL|COMSPEC|CLAUDE_CODE_SHELL\w*|CLAUDE_CODE_GIT_BASH_PATH|GIT_SSH\w*|GIT_EXEC_PATH)$/i, () => "Changes which programs run."],
  [/^(CLAUDE_CONFIG_DIR|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|XDG_CONFIG_HOME)$/i, () => "Changes which folder settings and sign-in are read from."],
  [/^(NODE_EXTRA_CA_CERTS|NODE_TLS_REJECT_UNAUTHORIZED|SSL_CERT_FILE|SSL_CERT_DIR|CLAUDE_CODE_CERT_STORE|CLAUDE_CODE_CLIENT_\w+)$/i, () => "Changes which connections the CLI trusts."],
  [/^CLAUDE_CODE_(USE|SKIP)_\w+$/i, () => "Changes which service Claude requests go to."],
  [/^(ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_OAUTH_TOKEN)$/i, () => "Replaces the account used for Claude requests."],
  [/^ANTHROPIC_CUSTOM_HEADERS$/i, () => "Adds headers to requests sent to Claude."],
];

function envWarnings(env: ProjectTrust["env"]) {
  return env.flatMap(({ name, value }) => {
    const warning = ENV_WARNINGS.find(([pattern]) => pattern.test(name));
    return warning ? [`${name}: ${warning[1](value)}`] : [];
  });
}

function rows(state: ProjectTrust): [label: string, code: string][] {
  const found: [string, string][] = [];
  if (state.instructions.length) found.push(["Instruction files", state.instructions.join("\n")]);
  for (const item of state.items) {
    if (item.kind === "hook") found.push([hookLabel(item.name, item.matcher), item.command ?? ""]);
    else if (item.name === "apiKeyHelper") found.push(["To get an API key", item.command ?? ""]);
    else found.push([`Setting: ${item.name}`, item.command ?? ""]);
  }
  if (state.env.length) found.push(["Environment variables", state.env.map(({ name, value }) => `${name}=${value}`).join("\n")]);
  return found;
}

function SettingsFiles({ files }: { files: ProjectTrust["files"] }) {
  const [open, setOpen] = useState(false);
  if (!files.length) return null;
  return (
    <div className="min-w-0">
      <Button variant="plain" size={24} className="-ml-2 text-accent-link" aria-expanded={open} onClick={() => setOpen(!open)}>
        View settings files
        <ChevronRight className={cn("icon-sm", open && "rotate-90")} aria-hidden="true" />
      </Button>
      {open
        ? files.map((file) => (
            <div key={file.name} className="mt-2 min-w-0">
              <p className="mb-1 font-mono text-footnote text-muted-foreground">{visible(file.name)}</p>
              {file.content === null ? (
                <p className="text-footnote text-muted-foreground">This file can't be shown.</p>
              ) : (
                <CodeView code={visible(file.content)} label={file.name} variant="compact" wrap maxHeight="30vh" className="rounded-control border-hairline" />
              )}
              {file.truncated ? <p className="mt-1 text-footnote text-warning">Cut off: only the first 100,000 characters are shown.</p> : null}
            </div>
          ))
        : null}
    </div>
  );
}

/**
 * Baris pemberitahuan di atas composer dan dialog "Trust this folder?" (mockup `docs/design/mockup-percaya-folder.html`).
 * Dialog memegang salinan yang sedang dibaca pemilik: `PUT` mengirim sidik salinan itu, jadi perubahan di belakang layar dijawab 409.
 */
export function FolderTrust({ conversationId, active, pending }: { conversationId: string | null; active: boolean; pending: boolean }) {
  const queryClient = useQueryClient();
  const state = useProjectTrust(conversationId);
  const [shown, setShown] = useState<ProjectTrust | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const returnRef = useRef<HTMLElement | null>(null);
  const safeRef = useRef<HTMLButtonElement>(null);
  const off = hasProjectSettings(state) && state.status !== "trusted";

  // Hook bisa ditulis selama giliran: baca ulang begitu selesai (`invalidate` tidak menyentuh query yang mati).
  useEffect(() => {
    if (!pending) void queryClient.invalidateQueries({ queryKey: ["project-trust", conversationId] });
  }, [pending, conversationId, queryClient]);

  useEffect(() => {
    if (!conversationId || !active || pending || !off || readDismissed()[conversationId] === state?.sha256) return;
    returnRef.current = document.activeElement as HTMLElement | null;
    setShown((current) => current ?? state);
  }, [conversationId, active, pending, off, state]);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ conversationId: string; returnTo?: HTMLElement | null }>).detail;
      if (detail.conversationId !== conversationId || !hasProjectSettings(state)) return;
      returnRef.current = detail.returnTo ?? (document.activeElement as HTMLElement | null);
      setShown(state);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, [conversationId, state]);

  if (!conversationId) return null;

  const remember = (next: ProjectTrust) => queryClient.setQueriesData({ queryKey: ["project-trust", conversationId] }, next);
  const close = () => {
    setShown(null);
    setMessage(null);
  };
  const notNow = () => {
    if (shown && shown.status !== "trusted") dismiss(conversationId, shown.sha256);
    close();
  };
  const save = async (method: "PUT" | "DELETE") => {
    setSaving(true);
    setMessage(null);
    try {
      const next = await apiJson<ProjectTrust>(trustUrl(conversationId), method === "PUT" ? { method, json: { sha256: shown?.sha256 } } : { method });
      if (method === "DELETE") dismiss(conversationId, next.sha256);
      remember(next);
      close();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const fresh = await apiJson<ProjectTrust>(trustUrl(conversationId)).catch(() => null);
        if (fresh) {
          remember(fresh);
          setShown(hasProjectSettings(fresh) ? fresh : null);
        }
        setMessage(error.code === "settings_changed" ? "These settings changed. Review them again." : "This folder can't be trusted.");
      } else setMessage("Could not save your choice. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const trusted = shown?.status === "trusted";
  const lines = shown ? rows(shown) : [];
  const warnings = shown ? envWarnings(shown.env) : [];
  const settings = shown?.findings.some((finding) => !finding.startsWith("instructions: ")) ?? false;
  const broken = shown && !shown.trustable ? shown.findings.filter((finding) => !/^instructions: |: (hook|setting) /.test(finding)) : [];

  return (
    <>
      {off ? (
        <div data-folder-trust="" role="status" className="mx-auto mb-1.5 flex w-full max-w-(--chat-column-width) items-center gap-2.5 rounded-xl border-hairline bg-surface px-3 py-2 text-left text-body has-[~[data-chat-composer]_[data-compact=true]]:max-w-[calc(var(--chat-column-width)*0.7)]">
          <span className="min-w-0 flex-1">
            {state?.status === "changed" ? "Project settings changed. Claude Code tools are off until you review them." : "Claude Code tools and project instructions are off in this folder."}
          </span>
          <Button
            variant="secondary"
            size={24}
            data-hit
            // fokus tetap di composer: blur membuatnya ringkas, baris menyempit, dan klik meleset dari tombol
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              returnRef.current = event.currentTarget;
              setShown(state);
            }}
          >
            Review folder
          </Button>
        </div>
      ) : null}
      <Dialog open={Boolean(shown)} onOpenChange={(open) => !open && notNow()}>
        {shown ? (
          <DialogContent
            size="md"
            className="flex max-h-[85vh] flex-col"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              safeRef.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (returnRef.current?.isConnected) returnRef.current.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>{trusted ? "Trusted folder" : "Trust this folder?"}</DialogTitle>
              <DialogDescription className="break-all font-mono text-footnote">{visible(shown.folder ?? "")}</DialogDescription>
            </DialogHeader>
            {/* Only the middle scrolls, so the title and the buttons stay in view. */}
            <div data-folder-trust-body="" className="-mx-2 min-h-0 space-y-4 overflow-y-auto overscroll-contain px-2">
              {settings ? (
                <p className="text-body text-warning">This folder has its own commands. {trusted ? "They" : "If you trust it, they"} run on your computer without approval cards and can change commands you approved.</p>
              ) : null}
              {shown.instructions.length ? <p className="text-body text-warning">Its instruction files can load other files in this folder, including secrets like .env, without asking.</p> : null}
              {warnings.length ? (
                <ul data-folder-trust-warnings="" className="space-y-1 text-body text-warning">
                  {warnings.map((warning, index) => (
                    <li key={index} className="wrap-anywhere">
                      {visible(warning)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {lines.length ? (
                <ul className="max-h-[35vh] min-w-0 divide-y divide-border overflow-y-auto rounded-xl border-hairline-strong">
                  {lines.map(([label, code], index) => (
                    <li key={index} className="px-3.5 py-2">
                      <p className="break-all text-body font-medium">{visible(label)}</p>
                      <code className="block whitespace-pre-wrap break-all font-mono text-footnote text-muted-foreground">{visible(code)}</code>
                    </li>
                  ))}
                </ul>
              ) : null}
              {broken.length ? (
                <div id="folder-trust-reason" className="text-footnote text-destructive-text">
                  <p>This folder can't be trusted until these files are fixed:</p>
                  {broken.map((finding) => (
                    <p key={finding} className="break-all">
                      {visible(finding)}
                    </p>
                  ))}
                </div>
              ) : null}
              <SettingsFiles key={shown.sha256} files={shown.files} />
              <p className="text-footnote text-muted-foreground">{trusted ? "You trust this folder. " : ""}
                {settings ? "Works asks again if these settings change, but not if the scripts they run change." : "Works does not ask again when instruction files change or new ones are added."}
              </p>
              {message ? (
                <p role="alert" className="text-footnote text-destructive-text">
                  {message}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              {trusted ? (
                <>
                  <Button variant="secondary" disabled={saving} onClick={() => void save("DELETE")}>
                    Stop trusting
                  </Button>
                  <Button ref={safeRef} variant="secondary" onClick={notNow}>
                    Done
                  </Button>
                </>
              ) : (
                <>
                  <Button ref={safeRef} variant="secondary" onClick={notNow}>
                    Not now
                  </Button>
                  <Button variant="primary" disabled={saving || !shown.trustable} aria-describedby={broken.length ? "folder-trust-reason" : undefined} onClick={() => void save("PUT")}>
                    Trust folder
                  </Button>
                </>
              )}
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
