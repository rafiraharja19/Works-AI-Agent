import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormRow, useAction } from "@/components/kit";
import { PaneBlock, paneInput, paneTextarea } from "@/components/settings/pane-form";
import { useUnsavedPrompt } from "@/hooks/use-unsaved-prompt";
import { toolsCatalogApi } from "@/lib/settings-api";

function splitList(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function CreateToolForm({ onDone }: { onDone: () => void }) {
  const { busy, run } = useAction();
  const [form, setForm] = useState({ name: "", description: "", functions: "", code: "", tests: "", network: "", env: "" });
  useUnsavedPrompt(Object.values(form).some((value) => value.trim()));
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  return (
    <form
      className="border-t-[0.5px] border-border"
      onSubmit={(event) => {
        event.preventDefault();
        void (async () => {
          const done = await run(
            () =>
              toolsCatalogApi.submit({
                name: form.name.trim(),
                description: form.description.trim(),
                functions: splitList(form.functions),
                code: form.code,
                tests: form.tests,
                ...(splitList(form.network).length ? { network: splitList(form.network) } : {}),
                ...(splitList(form.env).length ? { env: splitList(form.env) } : {}),
              }),
            "Submitted. It is checked and tested first, then waits for your approval in Skills & tools.",
          );
          if (done) onDone();
        })();
      }}
    >
      <FormRow label="Name" description="Lowercase letters, digits, and -." htmlFor="tool-name">
        <input id="tool-name" className={paneInput} value={form.name} onChange={(event) => set("name", event.target.value.toLowerCase())} required pattern="[a-z0-9][a-z0-9-]{0,63}" spellCheck={false} />
      </FormRow>
      <FormRow label="Functions" description="Names from the code below that become tools, separated by commas." htmlFor="tool-functions">
        <input id="tool-functions" className={paneInput} value={form.functions} onChange={(event) => set("functions", event.target.value)} required placeholder="add, multiply" spellCheck={false} />
      </FormRow>
      <FormRow label="What it does" description="One or two sentences. This is what the reviewer checks the code against." htmlFor="tool-description">
        <input id="tool-description" className={paneInput} value={form.description} onChange={(event) => set("description", event.target.value)} required maxLength={500} />
      </FormRow>
      <FormRow label="Code (server.py)" description="Python standard library only. Functions take and return JSON values." htmlFor="tool-code">
        <textarea id="tool-code" className={paneTextarea} value={form.code} onChange={(event) => set("code", event.target.value)} required spellCheck={false} />
      </FormRow>
      <FormRow label="Tests (tests/test_tool.py)" description="A unittest file that checks the functions. Required." htmlFor="tool-tests">
        <textarea id="tool-tests" className={paneTextarea} value={form.tests} onChange={(event) => set("tests", event.target.value)} required spellCheck={false} />
      </FormRow>
      <FormRow label="Allowed websites" description="Optional. Leave empty for no network access." htmlFor="tool-network">
        <input id="tool-network" className={paneInput} value={form.network} onChange={(event) => set("network", event.target.value)} placeholder="api.example.com" spellCheck={false} />
      </FormRow>
      <FormRow label="Environment names" description="Optional. Names it reads, never values." htmlFor="tool-env">
        <input id="tool-env" className={paneInput} value={form.env} onChange={(event) => set("env", event.target.value)} placeholder="EXAMPLE_TOKEN" spellCheck={false} />
      </FormRow>
      <PaneBlock className="flex items-end justify-end gap-2">
        <Button size={24} type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size={24} type="submit" variant="secondary" disabled={busy}>
          Submit for review
        </Button>
      </PaneBlock>
    </form>
  );
}
