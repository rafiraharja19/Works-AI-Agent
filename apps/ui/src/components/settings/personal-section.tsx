import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, PaneHeading, QueryState, Row, textareaClass, useAction } from "@/components/kit";
import { LearningCard } from "@/components/settings/learning-card";
import { PANE_SELECT, PaneQuery } from "@/components/settings/pane-form";
import { Select } from "@/components/ui/select";
import { deletePreference, listPreferences, updatePreference } from "@/lib/account-memory";
import { personalApi, type PersonalDocument, type PersonalKey, type PersonalVersion } from "@/lib/settings-api";
import { formatWhen } from "@/lib/format-when";

const COPY: Record<PersonalKey, { title: string; description: string; label: string; hint: string; placeholder: string }> = {
  about_me: {
    title: "About you",
    description: "A short note about who you are and how you like to work. Works reads it in every chat. Works may add facts you tell it about yourself; every change shows up below and can be undone.",
    label: "About you",
    hint: "Plain sentences work best. Never put passwords or keys here.",
    placeholder: "I study mechanical engineering, write in Indonesian, and prefer short answers with the numbers first.",
  },
  persona: {
    title: "Persona",
    description: "How Works should sound. It only changes tone and style; it never overrides safety rules, approvals, or what you ask for. Only you can edit it.",
    label: "Persona",
    hint: "Not used in incognito chats.",
    placeholder: "Friendly and direct. Explain like a patient teacher, and skip the filler.",
  },
};

function Version({ version, current, busy, onRevert }: { version: PersonalVersion; current: boolean; busy: boolean; onRevert: () => void }) {
  return (
    <li className="py-3 first:pt-0">
      <div className="flex flex-wrap items-center gap-2 text-body">
        <Badge tone={version.changed_by === "agent" ? "warn" : "neutral"}>{version.changed_by === "agent" ? "Works" : "You"}</Badge>
        <span className="text-footnote text-muted-foreground">{formatWhen(version.changed_at, { time: true })}</span>
        {current ? (
          <span className="ml-auto text-footnote text-muted-foreground">Current</span>
        ) : (
          <Button size={24} variant="secondary" className="ml-auto" disabled={busy} onClick={onRevert}>
            Restore this version
          </Button>
        )}
      </div>
      <ul className="mt-2 space-y-0.5 font-mono text-footnote">
        {version.diff.length === 0 ? <li className="text-muted-foreground">Cleared</li> : null}
        {version.diff.map((line, index) => (
          <li key={index} className={line.op === "add" ? "text-success-text" : "text-destructive-text"}>
            <span aria-hidden="true">{line.op === "add" ? "+ " : "− "}</span>
            <span className="sr-only">{line.op === "add" ? "Added: " : "Removed: "}</span>
            {line.text}
          </li>
        ))}
      </ul>
    </li>
  );
}

function DocumentCard({ docKey, document }: { docKey: PersonalKey; document: PersonalDocument }) {
  const copy = COPY[docKey];
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState(document.content);
  useEffect(() => setDraft(document.content), [document.content]);
  const history = useQuery({ queryKey: ["personal-history", docKey], queryFn: () => personalApi.history(docKey) });
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["personal"] });
    await queryClient.invalidateQueries({ queryKey: ["personal-history", docKey] });
  };
  const dirty = draft.trim() !== document.content;
  const tooLong = draft.length > document.limit;

  return (
    <>
      <PaneHeading>{copy.title}</PaneHeading>
      <PaneCard>
        <p className="px-3.5 py-[9px] text-footnote leading-[1.45] text-muted-foreground">{copy.description}</p>
        <FormRow label={copy.label} description={copy.hint} htmlFor={`personal-${docKey}`}>
          <textarea id={`personal-${docKey}`} className={textareaClass} rows={6} value={draft} placeholder={copy.placeholder} onChange={(event) => setDraft(event.target.value)} />
        </FormRow>
        <div className="flex flex-wrap items-center gap-2 border-t-[0.5px] border-border px-3.5 py-[9px]">
          <Button size={24} variant="secondary" disabled={busy || !dirty || tooLong} onClick={async () => (await run(() => personalApi.save(docKey, draft), `${copy.title} saved`)) && (await refresh())}>
            Save
          </Button>
          <Button size={24} variant="secondary" disabled={busy || !dirty} onClick={() => setDraft(document.content)}>
            Discard changes
          </Button>
          <span className={tooLong ? "ml-auto text-footnote text-destructive-text" : "ml-auto text-footnote text-muted-foreground"}>
            {draft.length} / {document.limit}
          </span>
        </div>
        {history.data && history.data.length > 0 ? (
          <details className="border-t-[0.5px] border-border px-3.5 py-[9px]">
            <summary className="cursor-pointer text-callout text-foreground">History ({history.data.length})</summary>
            <ul className="mt-3 divide-y divide-border">
              {history.data.map((version, index) => (
                <Version key={version.id} version={version} current={index === 0} busy={busy} onRevert={async () => (await run(() => personalApi.revert(docKey, version.id), "Version restored")) && (await refresh())} />
              ))}
            </ul>
          </details>
        ) : null}
      </PaneCard>
    </>
  );
}

const LANGUAGES = [
  { value: "same", label: "Same as my message", description: "Works answers in the language you wrote in", wrapDescription: true },
  { value: "id", label: "Indonesian" },
  { value: "en", label: "English" },
];

/** 31e.11a: preferensi `response_language`; "same" = tidak ada preferensi (dihapus, bukan disimpan sebagai teks). */
function AnswerLanguage() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const query = useQuery({ queryKey: ["account-preferences"], queryFn: listPreferences });
  const value = query.data?.preferences.find((item) => item.key === "response_language")?.value ?? "same";
  const off = query.data?.enabled === false;
  const save = async (next: string) => {
    if (busy || next === value) return;
    if (await run(() => (next === "same" ? deletePreference("response_language") : updatePreference("response_language", next)), "Saved")) {
      await queryClient.invalidateQueries({ queryKey: ["account-preferences"] });
    }
  };

  return (
    <>
      <PaneHeading>Answers</PaneHeading>
      <PaneCard>
        <PaneQuery query={query}>
          <Row label="Answer language" description={off ? "Turned off: Works is not saving preferences." : "A request in your message always wins. Code, commands, names, and quotes are never translated."}>
            <Select aria-label="Answer language" className={PANE_SELECT} value={value} options={LANGUAGES} disabled={off || busy} onValueChange={(next) => void save(next)} />
          </Row>
        </PaneQuery>
      </PaneCard>
    </>
  );
}

export function PersonalSection() {
  const query = useQuery({ queryKey: ["personal"], queryFn: personalApi.get });
  return (
    <div className="flex flex-col">
      <AnswerLanguage />
      <QueryState query={query}>
        {query.data ? (
          <>
            <DocumentCard docKey="about_me" document={query.data.about_me} />
            <DocumentCard docKey="persona" document={query.data.persona} />
          </>
        ) : null}
      </QueryState>
      <LearningCard />
    </div>
  );
}
