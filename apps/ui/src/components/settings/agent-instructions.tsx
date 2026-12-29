import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronRight } from "lucide-react";
import { PaneCard, PaneHeading, Row, useAction } from "@/components/kit";
import { PANE_SELECT, PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { Select } from "@/components/ui/select";
import { loadConversation } from "@/lib/chat-store";
import { getConversation } from "@/lib/conversations";
import { openOrFocusWorkspaceTab, switchTeam } from "@/lib/workspace/store";
import { formatMessageTime } from "@/lib/format-message-time";
import { agentInstructionsApi, type InstructionProfile, type InstructionsAnswer } from "@/lib/settings-api";

const PROFILES: { value: InstructionProfile; label: string; description: string; wrapDescription: boolean }[] = [
  { value: "classic", label: "Classic", description: "The full instructions Works uses today", wrapDescription: true },
  { value: "lean", label: "Lean", description: "Shorter instructions, fewer input tokens. Still being tested", wrapDescription: true },
];
const SHORT = 3;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function when(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "Unknown time";
  const { label } = formatMessageTime(ms);
  return new Date(ms).toDateString() === new Date().toDateString() ? `Today ${label}` : label;
}

function Names({ title, names }: { title: string; names: string[] }) {
  return (
    <div className="mt-2">
      <p className="text-footnote text-muted-foreground">{`${title} (${names.length})`}</p>
      <ul className="font-mono text-footnote md:columns-2 md:gap-x-4">
        {names.map((name) => (
          <li key={name} className="break-inside-avoid break-all">
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Judul dan Bot diambil dari rute percakapan yang sudah ada; daftar ini sendiri hanya membawa id. */
function OpenChat({ conversationId }: { conversationId: string }) {
  const navigate = useNavigate();
  const chat = useQuery({ queryKey: ["agent-instructions-chat", conversationId], queryFn: () => getConversation(conversationId) });
  const reason = chat.isError ? "Could not load this chat." : chat.data === null ? "This chat was deleted." : null;
  const open = () => {
    const row = chat.data;
    if (!row) return;
    const tab = { kind: "chat" as const, conversationId, title: row.title || "New chat" };
    if (row.bot_id && row.team_id) {
      switchTeam(row.team_id);
      openOrFocusWorkspaceTab({ ...tab, botId: row.bot_id }, { teamId: row.team_id });
    } else openOrFocusWorkspaceTab(tab, undefined);
    void navigate({ to: "/chat" });
    void loadConversation(conversationId);
  };
  return (
    <>
      <Button size={24} variant="secondary" disabled={!chat.data} onClick={open}>
        Open chat
      </Button>
      {reason ? <span className="text-footnote text-muted-foreground">{reason}</span> : null}
    </>
  );
}

function Answer({ answer }: { answer: InstructionsAnswer }) {
  const [open, setOpen] = useState(false);
  const { run } = useAction();
  const head = [when(answer.created_at), answer.model].filter(Boolean).join(" · ");
  const files = answer.rules.map((rule) => `${rule}.md`);
  const summary = [answer.profile === "lean" ? "Lean" : "Classic", count(files.length, "instruction file"), count(answer.tools.length, "tool")].join(" · ");
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <PaneBlock>
      <UnstyledButton className="flex w-full items-center gap-2 rounded-md text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-callout font-medium break-words">{head}</span>
          <span className="text-footnote text-muted-foreground">{summary}</span>
        </span>
        <Chevron className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </UnstyledButton>
      {open ? (
        <>
          <Names title="Instruction files" names={files} />
          <Names title="Tools sent" names={answer.tools} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button size={24} variant="secondary" onClick={() => void run(() => navigator.clipboard.writeText([head, summary, "", ...files, "", ...answer.tools].join("\n")), "List copied")}>
              Copy list
            </Button>
            <OpenChat conversationId={answer.conversation_id} />
          </div>
        </>
      ) : null}
    </PaneBlock>
  );
}

/** 31e.11c2: pilihan Classic/Lean dan daftar nama yang dikirim per jawaban (tanpa isi pesan atau ingatan). */
export function AgentInstructions() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["agent-instructions"], queryFn: agentInstructionsApi.get });
  const { busy, run } = useAction();
  const [all, setAll] = useState(false);
  const data = query.data;
  const answers = data?.answers ?? [];

  return (
    <>
      <PaneHeading>Agent instructions</PaneHeading>
      <PaneCard>
        <PaneQuery query={query}>
          <Row label="Instruction set" description={data?.env_locked ? "Set by the AI_CONTEXT_PROFILE environment variable on this computer. Remove it and restart Works to choose here." : "Applies to new answers. You can switch back at any time."}>
            <Select
              aria-label="Instruction set"
              className={PANE_SELECT}
              value={data?.profile ?? "classic"}
              options={PROFILES}
              disabled={busy || data?.env_locked}
              onValueChange={(next) =>
                void run(async () => queryClient.setQueryData(["agent-instructions"], await agentInstructionsApi.set(next as InstructionProfile)), "Instruction set changed")
              }
            />
          </Row>
        </PaneQuery>
      </PaneCard>
      <PaneHeading>Sent with recent answers</PaneHeading>
      <PaneCard>
        <PaneBlock className="text-footnote text-muted-foreground">File and tool names only. Messages and memories are never listed here.</PaneBlock>
        <PaneQuery query={query}>
          {answers.length === 0 ? (
            <PaneBlock className="text-footnote text-muted-foreground">Nothing yet. New answers appear here.</PaneBlock>
          ) : (
            (all ? answers : answers.slice(0, SHORT)).map((answer, index) => <Answer key={`${answer.created_at}-${index}`} answer={answer} />)
          )}
          {!all && answers.length > SHORT ? (
            <PaneBlock>
              <Button size={24} variant="secondary" onClick={() => setAll(true)}>{`Show all ${answers.length}`}</Button>
            </PaneBlock>
          ) : null}
        </PaneQuery>
      </PaneCard>
    </>
  );
}
