import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import { ChatArtifactAction } from "@/components/chat-artifact-action";
import { ChatComposer } from "@/components/chat-composer";
import { FileLinkScope } from "@/components/chat-file-link";
import { ChatMarkdown } from "@/components/chat-markdown";
import { SideProposalCard } from "@/components/side-proposal-card";
import { Button } from "@/components/ui/button";
import { QuestionCard } from "@/components/question-card/question-card";
import { MessageTimestamp } from "@/lib/format-message-time";
import { createProposal, listProposals, listSideQueue, PROPOSAL_LIMITS, submitSideActionResponse } from "@/lib/side-chat/api";
import { MAIN_CHAT_BUSY_FOLDER, type SideChatMessage, tabTitle, type SideChatTab } from "@/lib/side-chat/model";
import { describeError } from "@/lib/describe-error";
import { answerSideChatQuestion, ensureSideChat, refreshSideChat, sendSideChat, useSideChatTab } from "@/lib/side-chat/store";
import { notify } from "@/lib/notify";
import { gateAttachFiles } from "@/lib/upload-limits";
import { subscribeWebAttachments, takeWebAttachments, webAttachmentVersion, webOriginFor } from "@/lib/browser/web-attachment";

/**
 * Isi side chat yang dipakai bersama tab workspace dan jendela pop out (KP-4): transkrip, kartu izin / pertanyaan / rencana (V-1, D-3),
 * galat folder sibuk (V-3), catatan antrean (V-8), ActionArtifact (D-2) dan composer. Server satu-satunya penulis pesan giliran bertool.
 */
export function SideChatContent({ conversationId, sideChatId, userName }: { conversationId: string; sideChatId: string; userName: string }) {
  const tab = useSideChatTab(sideChatId);
  const listRef = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState("");
  // 34.9: lampiran Grab/Draw dari tab browser masuk ke composer ini (tetap lewat gerbang ukuran/jumlah berkas yang sama).
  const webVersion = useSyncExternalStore(subscribeWebAttachments, webAttachmentVersion);
  useEffect(() => {
    const incoming = takeWebAttachments(sideChatId);
    if (incoming.length === 0) return;
    setFiles((current) => {
      const { accepted, errors } = gateAttachFiles(current, incoming);
      new Set(errors).forEach((message) => notify.error(message));
      return [...current, ...accepted];
    });
  }, [sideChatId, webVersion]);

  useEffect(() => {
    void ensureSideChat(conversationId, sideChatId).catch(() => notify.error("Could not load this side chat."));
  }, [conversationId, sideChatId]);

  const lastText = tab?.messages.at(-1)?.text;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [tab?.messages.length, lastText, tab?.question]);

  const queue = useQuery({
    queryKey: ["side-chat-queue", conversationId, tab?.messages.length ?? 0, tab?.pending ?? false],
    queryFn: () => listSideQueue(conversationId),
    enabled: Boolean(tab && !tab.missing),
  });
  const client = useQueryClient();
  const proposalsKey = ["side-proposals", sideChatId] as const;
  const proposals = useQuery({
    queryKey: [...proposalsKey, tab?.messages.length ?? 0, tab?.pending ?? false],
    queryFn: () => listProposals(conversationId, sideChatId),
    enabled: Boolean(tab && !tab.missing),
  });
  const open = (proposals.data ?? []).filter((item) => item.status === "proposed");
  const queued = (queue.data ?? []).filter((item) => item.side_chat_id === sideChatId && item.status === "queued").length;

  if (!tab || (!tab.loaded && !tab.missing && tab.messages.length === 0)) {
    return <p className="m-auto px-6 text-footnote text-muted-foreground">Loading side chat…</p>;
  }
  if (tab.missing) {
    return <p data-side-chat-missing="" className="m-auto px-6 text-footnote text-muted-foreground">This side chat was deleted.</p>;
  }

  const attach = (picked: File[]) => {
    const { accepted, errors } = gateAttachFiles(files, picked);
    new Set(errors).forEach((message) => notify.error(message));
    if (accepted.length > 0) setFiles((current) => [...current, ...accepted]);
  };
  const lastAnswer = tab.messages.findLast((message) => message.role === "assistant" && message.text.trim() && !message.streaming)?.text;
  const refreshProposals = () => client.invalidateQueries({ queryKey: proposalsKey });
  // D-10: the manual button opens the same confirmation card as a tool proposal.
  const sendToMain = async () => {
    if (!lastAnswer) return;
    try {
      await createProposal(conversationId, sideChatId, tabTitle(tab).slice(0, PROPOSAL_LIMITS.title), lastAnswer.slice(0, PROPOSAL_LIMITS.content));
      await refreshProposals();
    } catch (cause) {
      notify.error(describeError(cause).title, { cause });
    }
  };
  const send = async (text: string) => {
    if (tab.pending || tab.question) return false;
    const attached = files;
    setFiles([]);
    await sendSideChat(sideChatId, text, { userName, files: attached, webOrigin: webOriginFor(attached) });
    return true;
  };

  return (
    <section
      aria-label="Side chat"
      data-side-chat=""
      // Teks side chat 2 px lebih kecil dari chat utama (Markdown membaca token ini).
      style={{ "--chat-body-size": "calc(1rem - 2px)", "--chat-body-leading": "1.6" } as React.CSSProperties}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-chat-bg text-card-foreground"
    >
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {tab.messages.length === 0 ? (
          <p className="px-1 py-2 text-footnote text-muted-foreground">Ask anything about the answer this tab was opened on. Use Send to main chat to share a result with the main chat.</p>
        ) : (
          <FileLinkScope conversationId={conversationId}>
            {tab.messages.map((message) => <SideChatBubble key={message.id} tab={tab} message={message} />)}
          </FileLinkScope>
        )}
        {tab.question ? (
          <div data-side-chat-question="">
            <QuestionCard
              key={tab.question.pendingId}
              questions={tab.question.questions}
              pendingId={tab.question.pendingId}
              failed={tab.question.sendFailed}
              disabled={tab.pending}
              onSubmit={(answers, rule) => answerSideChatQuestion(sideChatId, answers, rule)}
            />
          </div>
        ) : null}
        {open.map((proposal) => (
          <SideProposalCard key={proposal.id} proposal={proposal} conversationId={conversationId} onDone={() => void refreshProposals()} />
        ))}
      </div>
      {lastAnswer && open.length === 0 && !tab.pending ? (
        <div className="mx-4 mb-1 flex justify-end">
          <Button variant="plain" onClick={() => void sendToMain()}>Send to main chat</Button>
        </div>
      ) : null}
      {queued > 0 ? (
        <p data-side-chat-queue-note="" className="mx-4 mb-1 truncate text-caption text-muted-foreground">
          {queued === 1 ? "1 message waits to be sent to the main chat" : `${queued} messages wait to be sent to the main chat`}
        </p>
      ) : null}
      {tab.busyError ? (
        <p role="alert" data-side-chat-busy="" className="mx-4 mb-1 rounded-lg border-[0.5px] border-border bg-surface px-3 py-2 text-footnote text-destructive-text">
          {tab.busyError}
        </p>
      ) : null}
      <ChatComposer
        variant="side"
        pending={tab.pending || Boolean(tab.question)}
        attachments={files.map((file) => ({ file, url: null, name: file.name }))}
        prefill={null}
        onSend={send}
        onAttachFiles={attach}
        onRemoveAttachment={(index) => setFiles((current) => current.filter((_, i) => i !== index))}
        onReplaceAttachment={(index, file) => setFiles((current) => current.map((item, i) => (i === index ? file : item)))}
        initialDraft={draft}
        onDraftChange={setDraft}
        placeholder="Reply in side chat…"
      />
    </section>
  );
}

function messageTime(message: SideChatMessage): number | null {
  const ms = Date.parse(message.createdAt);
  return Number.isFinite(ms) ? ms : null;
}

function SideChatBubble({ tab, message }: { tab: SideChatTab; message: SideChatMessage }) {
  const time = message.streaming ? null : messageTime(message);
  if (message.role === "user") {
    return (
      <div className="space-y-0.5">
        <div className="flex justify-end">
          <p data-user-bubble="" className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-surface px-3 py-2 text-callout text-foreground [overflow-wrap:anywhere]">{message.text}</p>
        </div>
        {time !== null && (
          <div className="flex justify-end">
            <MessageTimestamp createdAt={time} />
          </div>
        )}
      </div>
    );
  }
  const busyFolder = message.toolActivity?.some((item) => item.error_code === MAIN_CHAT_BUSY_FOLDER);
  const actions = (message.artifacts ?? []).filter((artifact) => artifact.type === "action");
  return (
    <div className="space-y-1.5 text-body" style={{ fontFamily: "var(--font-response)" }} data-side-chat-answer="">
      {message.streaming && <ActivityStreamHeader startedAt={messageTime(message) ?? Date.now()} stage={message.stages?.at(-1)} />}
      {message.text ? <ChatMarkdown text={message.text} streaming={message.streaming} /> : null}
      {busyFolder ? (
        <p role="status" data-side-chat-busy-folder="" className="text-footnote text-muted-foreground">
          The main chat is using this folder, so the side chat could not change files. Try again when it finishes.
        </p>
      ) : null}
      {actions.map((artifact, index) => (
        <ChatArtifactAction
          key={index}
          artifact={artifact}
          disabled={tab.pending}
          onSubmit={async (decisions) => {
            const response = await submitSideActionResponse(tab.conversationId, tab.id, message.id, decisions);
            void refreshSideChat(tab.id);
            return response;
          }}
        />
      ))}
      {message.error && (
        <p role="alert" className="text-destructive-text">
          Could not answer. Try again.
        </p>
      )}
      {time !== null && <MessageTimestamp createdAt={time} />}
    </div>
  );
}
