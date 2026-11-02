import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Badge, Card, Field, inputClass, useAction } from "@/components/kit";
import { foldersApi, secretsApi } from "@/lib/settings-api";
import { useSetupStatus } from "@/lib/inbox-api";
import { AppToolbar } from "@/components/app-toolbar";
import { setSetupSkipped } from "@/lib/setup-flag";
import { NativeSelect, UnstyledButton } from "@/components/ui/unstyled";

const buttonClass =
  "min-h-10 rounded-md border border-border px-4 text-body hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60";
const primaryClass = "min-h-10 rounded-md bg-accent px-4 text-body font-semibold text-accent-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60";

/** Wizard sekali jalan: kunci Gemini (diuji), folder opsional, selesai. Provider lain tetap diatur di Settings > Models. */
export function SetupPage() {
  const status = useSetupStatus();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const [key, setKey] = useState("");
  const [result, setResult] = useState<{ ok: boolean; detail: string } | null>(null);
  const [folder, setFolder] = useState("");
  const [access, setAccess] = useState<"read" | "readwrite">("read");
  const folders = useQuery({ queryKey: ["folders"], queryFn: foldersApi.list });

  const providerDone = status.data?.steps.find((step) => step.id === "provider")?.done ?? false;

  async function saveKey(event: FormEvent) {
    event.preventDefault();
    setResult(null);
    const saved = await run(() => secretsApi.save("gemini_api_key", key.trim()));
    if (!saved) return;
    setKey("");
    try {
      setResult(await secretsApi.test("gemini_api_key"));
    } catch (error) {
      setResult({ ok: false, detail: error instanceof Error ? error.message : "The test failed." });
    }
    await queryClient.invalidateQueries({ queryKey: ["setup-status"] });
  }

  async function addFolder(event: FormEvent) {
    event.preventDefault();
    if (await run(() => foldersApi.add(folder.trim(), access), "Folder added")) {
      setFolder("");
      await Promise.all([folders.refetch(), queryClient.invalidateQueries({ queryKey: ["setup-status"] })]);
    }
  }

  function skip() {
    setSetupSkipped(true);
    void navigate({ to: "/chat" });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
    <AppToolbar title="Set up Works" />
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-4 overflow-y-auto px-4 py-6">
      <p className="text-body text-muted-foreground">Two quick steps and you can start chatting. You can change everything later in Settings.</p>

      <Card
        title="1. Connect an AI provider"
        description="Works needs an API key to talk to a model. Paste a Google Gemini key (free tier available at aistudio.google.com)."
        actions={<Badge tone={providerDone ? "good" : "warn"}>{providerDone ? "Connected" : "Required"}</Badge>}
      >
        <form onSubmit={saveKey} className="flex flex-col gap-3">
          <Field label="Gemini API key" hint="Stored encrypted on this computer. It is never shown again and never sent anywhere except Google.">
            <input className={inputClass} type="password" autoComplete="off" value={key} onChange={(event) => setKey(event.target.value)} placeholder="AIza…" />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <UnstyledButton type="submit" className={primaryClass} disabled={busy || key.trim().length < 8}>
              {busy ? "Saving…" : "Save and test"}
            </UnstyledButton>
            <Link to="/settings" search={{ section: "models" }} className="text-body underline underline-offset-4">
              Use another provider
            </Link>
          </div>
          {result ? (
            <p role="status" className={result.ok ? "text-body text-success" : "text-body text-destructive-text"}>
              {result.ok ? "The key works." : "The key was saved, but the test failed:"} {result.detail}
            </p>
          ) : null}
        </form>
      </Card>

      <Card
        title="2. Choose folders (optional)"
        description="Let the agent read (or read and write) specific folders. Without folders it can still chat, search the web, and use memory."
        actions={<Badge tone={(folders.data?.length ?? 0) > 0 ? "good" : "neutral"}>{(folders.data?.length ?? 0) > 0 ? `${folders.data?.length} added` : "Optional"}</Badge>}
      >
        <form onSubmit={addFolder} className="flex flex-col gap-3">
          <Field label="Folder path">
            <input className={inputClass} value={folder} onChange={(event) => setFolder(event.target.value)} placeholder="C:\Users\you\Documents\Notes" />
          </Field>
          <Field label="Access">
            <NativeSelect className={inputClass} value={access} onChange={(event) => setAccess(event.target.value as "read" | "readwrite")}>
              <option value="read">Read only</option>
              <option value="readwrite">Read and write (asks before changing files)</option>
            </NativeSelect>
          </Field>
          <div>
            <UnstyledButton type="submit" className={buttonClass} disabled={busy || !folder.trim()}>
              Add folder
            </UnstyledButton>
          </div>
        </form>
        {(folders.data?.length ?? 0) > 0 ? (
          <ul className="mt-3 flex flex-col gap-1 text-body">
            {folders.data?.map((item) => (
              <li key={item.path} className="break-all text-muted-foreground">
                {item.path} <span className="text-footnote">({item.access === "read" ? "read" : "read and write"})</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Link to="/chat" className={providerDone ? primaryClass : buttonClass + " pointer-events-none opacity-60"} aria-disabled={!providerDone}>
          Start chatting
        </Link>
        <UnstyledButton type="button" className="text-body underline underline-offset-4" onClick={skip}>
          Skip for now
        </UnstyledButton>
      </div>
    </div>
    </div>
  );
}
