import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Wrench } from "lucide-react";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery, PANE_SELECT, paneInput, paneTextarea } from "@/components/settings/pane-form";
import { McpForm } from "@/components/settings/access-section";
import { confirmAction } from "@/lib/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { toolsApi } from "@/lib/tools-api";
import { toolsCatalogApi } from "@/lib/settings-api";
import { Select } from "@/components/ui/select";

const SOURCE_LABEL = { builtin: "Built-in", mcp: "MCP server", authored: "Created" } as const;
const TIER_TONE = { read: "good", write: "warn", exec: "bad" } as const;
const STATUS_LABEL: Record<string, string> = { available: "Available", active: "Active", waiting: "Waiting for approval", inactive: "Inactive" };

function splitList(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function CreateToolForm({ onDone }: { onDone: () => void }) {
  const { busy, run } = useAction();
  const [form, setForm] = useState({ name: "", description: "", functions: "", code: "", tests: "", network: "", env: "" });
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
            "Submitted. It is checked and tested first, then waits for your approval in Knowledge, Tools.",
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
        <Button size="sm" type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="secondary" disabled={busy}>
          Submit for review
        </Button>
      </PaneBlock>
    </form>
  );
}

/** Kartu Tools (dulu Developer › Tools), kini bagian tab Installed di Skills & tools. `query` menyaring nama/deskripsi. */
export function ToolsCard({ query: search = "" }: { query?: string } = {}) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["tools-catalog"], queryFn: toolsCatalogApi.list, refetchInterval: 20000 });
  const { busy, run } = useAction();
  const [filter, setFilter] = useState<"all" | "builtin" | "mcp" | "authored">("all");
  const [adding, setAdding] = useState<"none" | "mcp" | "tool">("none");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["tools-catalog"] });
  const items = (query.data?.items ?? []).filter((item) => filter === "all" || item.source === filter)
    .filter((item) => !search.trim() || `${item.name} ${item.description ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <PaneCard
      title="Tools"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAdding(adding === "mcp" ? "none" : "mcp")} aria-expanded={adding === "mcp"}>
            Add MCP server
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAdding(adding === "tool" ? "none" : "tool")} aria-expanded={adding === "tool"}>
            Create tool
          </Button>
        </div>
      }
    >
      <PaneNote>Everything the assistant can use: built-in tools, tools from MCP servers, and tools created by you or by the assistant. Tools that write, run, or send always ask first.</PaneNote>
      {adding === "mcp" ? <PaneBlock><McpForm onDone={() => { setAdding("none"); void refresh(); }} /></PaneBlock> : null}
      {adding === "tool" ? <CreateToolForm onDone={() => { setAdding("none"); void refresh(); }} /> : null}
      <PaneQuery query={query}>
        <Row label="Show" description={`${query.data?.counts.builtin ?? 0} built-in · ${query.data?.counts.mcp ?? 0} from MCP servers · ${query.data?.counts.authored ?? 0} created`}>
          <Select
            aria-label="Show"
            className={PANE_SELECT}
            selectorIcon
            value={filter}
            onValueChange={(value) => setFilter(value as typeof filter)}
            options={[
              { value: "all", label: "All tools" },
              { value: "builtin", label: "Built-in" },
              { value: "mcp", label: "MCP servers" },
              { value: "authored", label: "Created" },
            ]}
          />
        </Row>
        {items.length > 0 ? (
          items.map((item) => (
            <Row
              key={`${item.source}-${item.name}`}
              label={<span className="break-all font-mono">{item.name}</span>}
              description={[item.description, item.detail].filter(Boolean).join(" · ") || undefined}
            >
              <Badge tone="neutral">{SOURCE_LABEL[item.source]}</Badge>
              {item.tier ? <Badge tone={TIER_TONE[item.tier as keyof typeof TIER_TONE] ?? "neutral"}>{item.approval ? `${item.tier} · asks first` : item.tier}</Badge> : null}
              <Badge tone={item.status === "active" || item.status === "available" ? "good" : item.status === "waiting" ? "warn" : "neutral"}>{STATUS_LABEL[item.status] ?? item.status}</Badge>
              {item.source === "authored" && item.status === "active" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  aria-label={`Withdraw ${item.name}`}
                  onClick={async () => {
                    if (await confirmAction(`The tool "${item.name}" stops being available. An earlier version, if there is one, becomes active again.`, { title: "Withdraw this tool?", confirmLabel: "Withdraw", destructive: true })) {
                      if (await run(() => toolsApi.withdraw(item.name), "Tool withdrawn")) await refresh();
                    }
                  }}
                >
                  Withdraw
                </Button>
              ) : null}
            </Row>
          ))
        ) : (
          <PaneBlock>
            <EmptyState icon={Wrench}>No tools match this filter.</EmptyState>
          </PaneBlock>
        )}
      </PaneQuery>
    </PaneCard>
  );
}
