import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiJson } from "@/lib/api";
import { BOT_TEAMS_QUERY_KEY, formatStyleLabel, formatWorkModeLabel } from "@/lib/bot-teams-api";
import { describeError } from "@/lib/describe-error";

export type BotProposalValue = string | string[];

export type BotProposal = {
  id: string;
  bot_id: string;
  bot_name: string;
  status: "pending" | "approved" | "declined" | "expired";
  changes: Record<string, BotProposalValue>;
  before: Record<string, BotProposalValue>;
  reason: string;
  created_at: string;
};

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

export function BotProposalCard({ proposal }: { proposal: BotProposal }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: "approve" | "decline") => {
    setBusy(true);
    setError(null);
    try {
      await apiJson(`/api/bot-proposals/${encodeURIComponent(proposal.id)}/${decision}`, { method: "POST" });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      await Promise.all(
        [["bot-proposals"], BOT_TEAMS_QUERY_KEY, ["bots"], ["bot-detail"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      setBusy(false);
    }
  };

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
        <div className="flex justify-end gap-2">
          <Button size={28} variant="secondary" disabled={busy} onClick={() => void decide("decline")}>
            Reject
          </Button>
          <Button size={28} variant="primary" disabled={busy} onClick={() => void decide("approve")}>
            Approve
          </Button>
        </div>
      ) : (
        <p role="status" className="text-footnote font-medium text-muted-foreground">{STATUS_TEXT[proposal.status]}</p>
      )}
    </section>
  );
}
