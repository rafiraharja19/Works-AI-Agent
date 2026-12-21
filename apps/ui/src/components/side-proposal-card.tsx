import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { refreshActiveConversationMessages } from "@/lib/chat-store";
import { describeError } from "@/lib/describe-error";
import { notify } from "@/lib/notify";
import { declineProposal, PROPOSAL_LIMITS, sendProposal, sideQueueKey, type SideProposal } from "@/lib/side-chat/api";

const FIELD = "block w-full rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-1.5 text-callout text-foreground focus-visible:border-muted-foreground";

function Counter({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <span data-over={value > max ? "" : undefined} aria-label={`${label} ${value} of ${max}`} className={value > max ? "text-caption text-destructive-text" : "text-caption text-muted-foreground"}>
      {value}/{max}
    </span>
  );
}

/** Editable preview of what the side chat wants to send to the main chat (KS-3, V-2, D-10). Nothing leaves the tab until Send. */
export function SideProposalCard({ proposal, conversationId, onDone }: { proposal: SideProposal; conversationId: string; onDone: () => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState(proposal.title);
  const [content, setContent] = useState(proposal.content);
  const [files, setFiles] = useState(proposal.files);
  const [busy, setBusy] = useState(false);
  const valid =
    title.trim().length > 0 && title.length <= PROPOSAL_LIMITS.title && content.trim().length > 0 && content.length <= PROPOSAL_LIMITS.content && files.length <= PROPOSAL_LIMITS.files;

  const send = async () => {
    setBusy(true);
    try {
      const result = await sendProposal(conversationId, proposal.side_chat_id, proposal.id, { title: title.trim(), content, files });
      notify.action(result.delivered ? "Sent to the main chat." : "Queued. It will be sent when the main chat is free.");
      if (result.delivered) void refreshActiveConversationMessages(conversationId);
      await client.invalidateQueries({ queryKey: sideQueueKey(conversationId) });
      onDone();
    } catch (cause) {
      notify.error(describeError(cause).title, { cause });
      setBusy(false);
    }
  };
  const decline = async () => {
    setBusy(true);
    try {
      await declineProposal(conversationId, proposal.side_chat_id, proposal.id);
      onDone();
    } catch (cause) {
      notify.error(describeError(cause).title, { cause });
      setBusy(false);
    }
  };

  return (
    <section aria-label="Send to main chat" data-side-proposal="" className="space-y-2 rounded-xl border-[0.5px] border-border bg-surface px-3 py-3">
      <p className="text-footnote font-medium text-foreground">Send to main chat?</p>
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor={`sp-title-${proposal.id}`} className="text-footnote text-muted-foreground">Title</label>
          <Counter value={title.length} max={PROPOSAL_LIMITS.title} label="Title length" />
        </div>
        <input id={`sp-title-${proposal.id}`} value={title} onChange={(event) => setTitle(event.target.value)} className={FIELD} />
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor={`sp-content-${proposal.id}`} className="text-footnote text-muted-foreground">Message</label>
          <Counter value={content.length} max={PROPOSAL_LIMITS.content} label="Message length" />
        </div>
        <textarea id={`sp-content-${proposal.id}`} value={content} rows={5} onChange={(event) => setContent(event.target.value)} className={`${FIELD} resize-y`} />
      </div>
      {files.length > 0 || proposal.files_more > 0 ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-footnote text-muted-foreground">Files changed</span>
            <Counter value={files.length} max={PROPOSAL_LIMITS.files} label="File count" />
          </div>
          <ul className="space-y-0.5">
            {files.map((file) => (
              <li key={file} className="flex items-center gap-2 text-footnote">
                <span className="min-w-0 flex-1 truncate font-mono text-foreground">{file}</span>
                <Button variant="plain" aria-label={`Remove ${file}`} onClick={() => setFiles((current) => current.filter((item) => item !== file))}>Remove</Button>
              </li>
            ))}
            {proposal.files_more > 0 ? <li className="text-footnote text-muted-foreground">+{proposal.files_more} more</li> : null}
          </ul>
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => void decline()}>Don't send</Button>
        <Button variant="primary" disabled={busy || !valid} onClick={() => void send()}>Send</Button>
      </div>
    </section>
  );
}
