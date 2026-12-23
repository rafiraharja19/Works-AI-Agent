import { ChatBubble } from "@/components/chat-markdown";
import { LinkifiedText } from "@/components/inline-link";

/** Label sesuai mockup 14c-0: "Steer" (sudah disisipkan), menunggu, diantre ke giliran berikut (mesin CLI, Fase 23), atau tidak terkirim karena Stop. */
export type SteerState = "added" | "waiting" | "queued" | "stopped";

const LABEL: Record<SteerState, string> = {
  added: "Steer",
  waiting: "Steer · added after the current step",
  queued: "Steer · sent when the engine finishes this turn",
  stopped: "Steer · not sent, the task was stopped",
};

export function steerLabel(state: SteerState, engine?: string): string {
  return state === "queued" && engine ? `Steer · sent when ${engine} finishes this turn` : LABEL[state];
}

/** 31c.2: pemberitahuan satu baris di awal jawaban; token label sama dengan SteerNote. */
export function ContextNote({ text }: { text: string }) {
  return (
    <p role="status" data-context-note="" className="activity-enter px-2 text-footnote text-muted-foreground">
      {text}
    </p>
  );
}

/** Catatan pengguna di tengah giliran: gelembung user dengan label kecil di atas teks (mockup `steerView`). */
export function SteerNote({ text, state, engine }: { text: string; state: SteerState; engine?: string }) {
  return (
    <div data-steer-note="" data-steer-state={state} className="activity-enter flex flex-col items-end gap-0.5">
      <small data-steer-label="" className="pr-1 text-footnote text-muted-foreground">{steerLabel(state, engine)}</small>
      <ChatBubble role="user">
        <LinkifiedText text={text} />
      </ChatBubble>
    </div>
  );
}
