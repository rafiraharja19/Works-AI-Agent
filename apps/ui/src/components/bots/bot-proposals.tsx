import { useEffect, useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { apiJson } from "@/lib/api";
import { BOT_TEAMS_QUERY_KEY, formatStyleLabel, formatWorkModeLabel, getTeamInitials } from "@/lib/bot-teams-api";
import { describeError } from "@/lib/describe-error";

export type BotProposalValue = string | string[];

type ProposalBase = {
  id: string;
  bot_id: string;
  bot_name: string;
  status: "pending" | "approved" | "declined" | "expired";
  created_at: string;
};

export type ConfigProposal = ProposalBase & {
  kind?: "config_diff";
  changes: Record<string, BotProposalValue>;
  before: Record<string, BotProposalValue>;
  reason: string;
};

export type NewBotProposal = ProposalBase & {
  kind: "new_bot";
  name: string;
  description: string;
  role_tag: string;
  soul: string;
  team_name: string;
  work_mode: string | null;
};

export type BotProposal = ConfigProposal | NewBotProposal;

type ConversationProposals = { proposals: BotProposal[]; interview_bot_id: string | null };

const FIELD_LABELS: Record<string, string> = {
  soul: "Instructions (SOUL)",
  description: "Description",
  role_tag: "Role",
  style: "Answer style",
  work_mode: "Permission mode",
  tools: "Tools",
  skills: "Skills",
  mcp: "MCP",
  folders: "Folders",
};

const MODE_RANK: Record<string, number> = { plan: 0, manual: 1, auto: 2, full_access: 3 };

const STATUS_TEXT: Record<Exclude<BotProposal["status"], "pending">, string> = {
  approved: "Approved. The new setup is applied.",
  declined: "Rejected. Nothing changed.",
  expired: "Expired. The bot changed after this suggestion, so ask for a new one.",
};

/** Usulan dan status wawancara satu percakapan; dibaca ulang setiap giliran selesai. */
export function useBotProposals(conversationId: string | null | undefined, turnPending: boolean) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["bot-proposals", conversationId],
    queryFn: () => apiJson<ConversationProposals>(`/api/bot-proposals?conversation_id=${encodeURIComponent(conversationId!)}`),
    enabled: Boolean(conversationId),
    retry: false,
  });
  useEffect(() => {
    if (!turnPending && conversationId) void queryClient.invalidateQueries({ queryKey: ["bot-proposals", conversationId] });
  }, [turnPending, conversationId, queryClient]);
  return { proposals: query.data?.proposals ?? [], interviewBotId: query.data?.interview_bot_id ?? null };
}

function errorText(cause: unknown): string {
  const { title, hint } = describeError(cause);
  return hint ? `${title}. ${hint}` : title;
}

export function SkipInterviewButton({ botId }: { botId: string }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      <Button
        size={24}
        variant="secondary"
        onClick={async () => {
          try {
            await apiJson(`/api/bots/${encodeURIComponent(botId)}/kickoff/skip`, { method: "POST" });
            await queryClient.invalidateQueries({ queryKey: ["bot-proposals"] });
          } catch (cause) {
            setError(errorText(cause));
          }
        }}
      >
        Skip setup
      </Button>
      {error ? <span role="alert" className="text-footnote text-destructive-text">{error}</span> : null}
    </div>
  );
}

function formatValue(field: string, value: string): string {
  if (field === "style") return formatStyleLabel(value);
  if (field === "work_mode") return formatWorkModeLabel(value);
  return value;
}

/** Nilai penuh, tanpa dipotong, sebagai teks biasa (isinya berasal dari model). */
function Value({ field, value }: { field: string; value: BotProposalValue | undefined }) {
  if (Array.isArray(value)) {
    return value.length ? (
      <ul className="space-y-0.5">
        {value.map((item) => (
          <li key={item} className="break-all">{item}</li>
        ))}
      </ul>
    ) : (
      <span className="text-muted-foreground">None</span>
    );
  }
  return value ? <span className="whitespace-pre-wrap break-words">{formatValue(field, value)}</span> : <span className="text-muted-foreground">Empty</span>;
}

// Folder dari backend bisa berbeda huruf besar/kecil (Windows), dan subfolder dari folder lama bukan akses baru.
function sameItem(field: string, a: string, b: string): boolean {
  return field === "folders" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function covers(field: string, old: string, item: string): boolean {
  if (sameItem(field, old, item)) return true;
  return field === "folders" && item.toLowerCase().startsWith(`${old.toLowerCase().replace(/[\\/]$/, "")}\\`);
}

function widensAccess(field: string, before: BotProposalValue | undefined, after: BotProposalValue): boolean {
  if (field === "work_mode") return (MODE_RANK[String(after)] ?? 0) > (MODE_RANK[String(before)] ?? 0);
  if (!Array.isArray(after)) return false;
  const old = Array.isArray(before) ? before : [];
  return after.some((item) => !old.some((entry) => covers(field, entry, item)));
}

function ChangeRow({ field, before, after }: { field: string; before: BotProposalValue | undefined; after: BotProposalValue }) {
  const old = Array.isArray(before) ? before : [];
  const added = Array.isArray(after) ? after.filter((item) => !old.some((entry) => sameItem(field, entry, item))) : [];
  const removed = Array.isArray(after) ? old.filter((item) => !after.some((entry) => sameItem(field, entry, item))) : [];
  return (
    <div data-change-field={field} className="space-y-1 border-t-[0.5px] border-border py-2">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-footnote font-medium text-foreground">{FIELD_LABELS[field] ?? field}</h4>
        {widensAccess(field, before, after) ? <span data-widens="" className="text-caption font-medium text-status-warning-text">More access</span> : null}
      </div>
      <dl className="grid grid-cols-1 gap-2 text-footnote sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-caption text-muted-foreground">Now</dt>
          <dd data-old="" className="text-muted-foreground"><Value field={field} value={before} /></dd>
        </div>
        <div className="min-w-0">
          <dt className="text-caption text-muted-foreground">Suggested</dt>
          <dd data-new="" className="text-foreground"><Value field={field} value={after} /></dd>
        </div>
      </dl>
      {added.length ? <p className="break-all text-caption text-status-warning-text">Adds: {added.join(", ")}</p> : null}
      {removed.length ? <p className="break-all text-caption text-muted-foreground">Removes: {removed.join(", ")}</p> : null}
    </div>
  );
}

function useDecision(proposalId: string) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: "approve" | "decline") => {
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/bot-proposals/${encodeURIComponent(proposalId)}/${decision}`, { method: "POST" });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      await Promise.all(
        [["bot-proposals"], BOT_TEAMS_QUERY_KEY, ["bots"], ["bot-detail"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      setBusy(false);
    }
  };

  return { busy, error, decide };
}

export function BotProposalCard({ proposal }: { proposal: BotProposal }) {
  return proposal.kind === "new_bot" ? <NewBotCard proposal={proposal} /> : <ConfigCard proposal={proposal} />;
}

/** Instruksi tertutup bawaan; seluruhnya bisa dibaca sebelum Create. */
function Instructions({ text }: { text: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const soul = text.trim();
  const lines = soul.split("\n").length;
  if (!soul) return <p className="mt-1.5 ml-12 text-callout text-muted-foreground">No instructions yet</p>;
  return (
    <div className="mt-1.5 ml-12">
      <UnstyledButton type="button" className="cursor-pointer text-left text-callout font-medium text-accent-link hover:underline" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {open ? "Hide instructions" : lines > 1 ? `Read its instructions (${lines} lines)` : "Read its instructions"}
      </UnstyledButton>
      {open ? (
        <p id={id} data-soul="" className="mt-2 whitespace-pre-wrap break-words text-body leading-[1.6] text-foreground">
          {soul}
        </p>
      ) : null}
    </div>
  );
}

// Kartu satu baris pilihan pemilik 2026-12-25 (mockup-kartu-usulan-bot.html, B); setelah dijawab tinggal nama dan status.
function NewBotCard({ proposal }: { proposal: NewBotProposal }) {
  const { busy, error, decide } = useDecision(proposal.id);
  const pending = proposal.status === "pending";
  const avatar = (size: string) => (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full border border-border bg-surface-2 text-callout font-semibold text-foreground ${size}`}>
      {getTeamInitials(proposal.name)}
    </span>
  );
  const name = <h3 className="min-w-0 break-words text-headline font-semibold text-foreground">{proposal.name}</h3>;
  return (
    <section
      aria-label={`${proposal.bot_name} suggests a new bot`}
      data-bot-proposal={proposal.id}
      data-status={proposal.status}
      className="rounded-card border border-border bg-chat-surface px-3.5 py-3"
    >
      {pending ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {avatar("size-9")}
            {/* basis 220 px: di bawah lebar kartu sekitar 480 px tombol turun ke baris berikutnya */}
            <div className="min-w-55 flex-1">
              {name}
              <p className="whitespace-pre-wrap break-words text-callout text-foreground">{proposal.description}</p>
            </div>
            <div className="ml-auto">
              <DecisionButtons size={32} decline="Not now" approve="Create bot" busy={busy} decide={decide} />
            </div>
          </div>
          <Instructions text={proposal.soul} />
          {proposal.work_mode ? <p className="mt-1.5 ml-12 text-callout text-muted-foreground">Starts in {formatWorkModeLabel(proposal.work_mode)}, not Full access.</p> : null}
          {error ? <p role="alert" className="mt-1.5 ml-12 text-footnote text-destructive-text">{error}</p> : null}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {avatar("size-6")}
          {name}
          <p role="status" className="min-w-0 break-words text-footnote text-muted-foreground">
            {proposal.status === "approved"
              ? `Created. Now in ${proposal.team_name}.`
              : proposal.status === "declined"
                ? "Not created."
                : "Expired. This bot can no longer be created."}
          </p>
        </div>
      )}
    </section>
  );
}

function DecisionButtons({ size = 28, decline, approve, busy, decide }: { size?: 28 | 32; decline: string; approve: string; busy: boolean; decide: ReturnType<typeof useDecision>["decide"] }) {
  return (
    <div className="flex justify-end gap-2">
      <Button size={size} variant="secondary" disabled={busy} onClick={() => void decide("decline")}>
        {decline}
      </Button>
      <Button size={size} variant="primary" disabled={busy} onClick={() => void decide("approve")}>
        {approve}
      </Button>
    </div>
  );
}

function ConfigCard({ proposal }: { proposal: ConfigProposal }) {
  const { busy, error, decide } = useDecision(proposal.id);

  return (
    <section
      aria-label={`${proposal.bot_name} suggests its setup`}
      data-bot-proposal={proposal.id}
      data-status={proposal.status}
      className="rounded-xl border-[0.5px] border-border bg-surface px-3.5 py-3"
    >
      <h3 className="flex items-center gap-1.5 text-callout font-semibold text-foreground">
        <Sparkles className="icon-sm shrink-0 text-accent" strokeWidth={1.75} aria-hidden="true" />
        <span className="min-w-0 break-words">{proposal.bot_name} suggests its setup</span>
      </h3>
      <p className="text-caption text-muted-foreground">propose_bot_config · nothing changes until you approve</p>
      {proposal.reason ? <p className="mt-1 whitespace-pre-wrap break-words text-footnote text-foreground">{proposal.reason}</p> : null}
      <div className="mt-2">
        {Object.entries(proposal.changes).map(([field, after]) => (
          <ChangeRow key={field} field={field} before={proposal.before[field]} after={after} />
        ))}
      </div>
      {error && proposal.status === "pending" ? <p role="alert" className="mb-2 text-footnote text-destructive-text">{error}</p> : null}
      {proposal.status === "pending" ? (
        <DecisionButtons decline="Reject" approve="Approve" busy={busy} decide={decide} />
      ) : (
        <p role="status" className="text-footnote font-medium text-muted-foreground">{STATUS_TEXT[proposal.status]}</p>
      )}
    </section>
  );
}
