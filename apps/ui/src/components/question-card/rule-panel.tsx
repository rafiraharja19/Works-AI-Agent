import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { InlineCode } from "@/components/inline-code";
import { approvalsApi, type CardRule, type RulePreview, type RuleScope } from "@/lib/settings-api";
import type { AskUserQuestionItem } from "@/lib/chat-sse";

/** "Always allow…" pada kartu izin (26.4, mockup A1): opsi, panel "Edit rule", dan baris "Rule saved". */

export const ALWAYS_ID = "always";

/** `undefined` = masih diperiksa; `null` = kartu ini tidak boleh dibuatkan aturan (server yang memutuskan). */
export function useCardRule(pendingId: string | undefined): RulePreview | null | undefined {
  const [state, setState] = useState<RulePreview | null | undefined>(pendingId ? undefined : null);
  useEffect(() => {
    if (!pendingId) return setState(null);
    let live = true;
    setState(undefined);
    approvalsApi.previewCardRule(pendingId).then(
      (preview) => live && setState(preview),
      () => live && setState(null),
    );
    return () => {
      live = false;
    };
  }, [pendingId]);
  return state;
}

/** Opsi kartu: bila aturan boleh dibuat, tiga opsi Allow / Always allow… / Deny; selama diperiksa opsi sesi ditahan supaya angka 2 tidak memberi izin sesi. */
export function ruleOptions(question: AskUserQuestionItem, rule: RulePreview | null | undefined): AskUserQuestionItem {
  if (!rule) return question;
  const pick = (id: string) => question.options.find((option) => option.id === id);
  const approve = pick("approve");
  const deny = pick("deny");
  if (!approve || !deny) return question;
  return { ...question, options: [{ ...approve, label: "Allow", description: undefined }, { id: ALWAYS_ID, label: "Always allow…", tone: "neutral" }, { ...deny, description: undefined }] };
}

const NOUN: Record<string, string> = { run_shell: "commands", mcp_call: "tools" };

function Samples({ items }: { items: string[] }) {
  return items.map((item, index) => (
    <Fragment key={item}>
      {index > 0 ? ", " : null}
      <InlineCode className="break-all font-mono text-caption">{item}</InlineCode>
    </Fragment>
  ));
}

export function RulePanel({
  pendingId,
  initial,
  start,
  disabled,
  onSave,
  onCancel,
}: {
  pendingId: string;
  initial: RulePreview;
  /** Pola dan cakupan dari percobaan simpan yang gagal. */
  start?: { pattern: string; scope: RuleScope };
  disabled?: boolean;
  onSave: (rule: CardRule) => void;
  onCancel: () => void;
}) {
  const [pattern, setPattern] = useState(start?.pattern ?? initial.pattern);
  const [scope, setScope] = useState<RuleScope>(start?.scope ?? initial.scope);
  const [edited, setEdited] = useState(Boolean(start));
  const [preview, setPreview] = useState<RulePreview | null>(start ? null : initial);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);

  const trimmed = pattern.trim();
  const current = preview !== null && preview.scope === scope && preview.pattern === trimmed;
  useEffect(() => {
    if (current || !trimmed) return;
    let live = true;
    const timer = window.setTimeout(() => {
      approvalsApi.previewCardRule(pendingId, { scope, pattern: edited ? trimmed : undefined }).then(
        (next) => {
          if (!live) return;
          setError(null);
          setPreview(next);
          if (!edited) setPattern(next.pattern);
        },
        (reason: unknown) => {
          if (!live) return;
          setPreview(null);
          setError(reason instanceof Error ? reason.message : "Couldn't check this pattern.");
        },
      );
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [pendingId, trimmed, scope, edited, current]);

  const ready = current && !disabled;
  const save = () => {
    if (ready) onSave({ pattern: trimmed, scope, tool: preview.tool, folder: scope === "folder" ? preview.folder : null });
  };
  // Tombol panel tidak boleh sampai ke kartu: Ctrl+Enter akan meng-Allow dan panah akan dipindahkan oleh baris opsi.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === "Enter") {
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement) {
        event.preventDefault();
        save();
      }
    } else if (event.key.startsWith("Arrow")) {
      event.stopPropagation();
    }
  };

  const noun = NOUN[initial.tool] ?? "files";
  return (
    <div role="group" aria-label="Edit rule" data-rule-panel="" onKeyDown={onKeyDown} className="flex flex-col gap-2 rounded-control border-hairline bg-surface p-2.5">
      <div>
        <label htmlFor={id} className="mb-1 block text-callout text-foreground">
          Allow {noun} that match
        </label>
        <input
          ref={input}
          id={id}
          type="text"
          spellCheck={false}
          autoComplete="off"
          disabled={disabled}
          value={pattern}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-result`}
          onChange={(event) => {
            setEdited(true);
            setError(null);
            setPattern(event.target.value);
          }}
          className="input-field w-full font-mono text-footnote"
        />
      </div>
      <p id={`${id}-result`} aria-live="polite" className={error ? "text-footnote text-destructive-text" : "text-footnote text-muted-foreground"}>
        {error ??
          (!trimmed ? (
            "Enter a pattern."
          ) : !current ? (
            "Checking…"
          ) : (
            <>
              Matches: <Samples items={preview.matches} />.
              {preview.excludes.length > 0 ? (
                <>
                  {" "}
                  Does not match: <Samples items={preview.excludes} />.
                </>
              ) : null}
            </>
          ))}
      </p>
      <div>
        <p aria-hidden="true" className="mb-1 text-callout text-foreground">
          Where
        </p>
        <Select
          aria-label="Where"
          size="sm"
          selectorIcon
          className="w-auto"
          value={scope}
          onValueChange={(next) => {
            setError(null);
            setScope(next as typeof scope);
          }}
          options={initial.scopes.map((value) => ({ value, label: value === "folder" ? "This folder" : "Everywhere" }))}
        />
      </div>
      <p className="break-words text-footnote text-muted-foreground">
        {scope === "folder" ? `Only in ${initial.folder}.` : initial.tool === "mcp_call" ? "In every chat." : "In every folder Works may use."} You can change or remove rules in Approvals &amp; safety.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" size={24} data-hit className="dark:bg-surface dark:hover:bg-surface-2" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" size={24} data-hit disabled={!ready} onClick={save} aria-keyshortcuts="Control+Enter">
          Save rule and allow
        </Button>
      </div>
    </div>
  );
}

const SAVED_VERB: Record<string, string> = { run_shell: "run commands", mcp_call: "use tools" };

/** Baris aktivitas sesudah kartu dijawab lewat aturan. */
export function RuleSavedRow({ rule, onManage }: { rule: CardRule; onManage: () => void }) {
  return (
    <p role="status" data-rule-saved="" className="flex items-start gap-1.5 text-callout text-muted-foreground">
      <Check className="icon-md mt-0.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">
        Allowed · Rule saved: {SAVED_VERB[rule.tool] ?? "work with files"} matching <InlineCode className="break-all font-mono text-footnote">{rule.pattern}</InlineCode>
        {rule.folder ? (
          <>
            {" "}
            in <InlineCode className="break-all font-mono text-footnote">{rule.folder}</InlineCode>
          </>
        ) : (
          " everywhere"
        )}
        .{" "}
        <Button variant="plain" size={24} data-hit onClick={onManage}>
          Manage in Approvals &amp; safety
        </Button>
      </span>
    </p>
  );
}
