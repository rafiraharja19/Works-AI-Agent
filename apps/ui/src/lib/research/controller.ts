import type { ResearchTransport } from "./api";
import { isResearchTerminal, parseResearchJob, type ResearchJob } from "./types";

export type ResearchContext = { userId: string; conversationId: string | null; incognito: boolean };
export type ResearchBridge = {
  prepare(adopt?: (conversationId: string) => void): Promise<string | null>;
  refresh(conversationId: string, resultMessageId: string | null): Promise<boolean>;
};
export type ResearchState = {
  available: boolean;
  selected: boolean;
  busy: boolean;
  job: ResearchJob | null;
  error: "restore" | "create" | "cancel" | "connection" | "result" | null;
  connection: "idle" | "checking" | "events" | "polling";
  resultVisible: boolean | null;
};
export const EMPTY_RESEARCH_STATE: ResearchState = {
  available: false,
  selected: false,
  busy: false,
  job: null,
  error: null,
  connection: "idle",
  resultVisible: null,
};
const initial = EMPTY_RESEARCH_STATE;
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted) finish();
  });
}

/** One current conversation; scope changes revoke all asynchronous callbacks. */
export class ResearchController {
  private state: ResearchState = initial;
  private context: ResearchContext | null = null;
  private bridge: ResearchBridge | null = null;
  private abort = new AbortController();
  private generation = 0;
  private listeners = new Set<() => void>();
  private attempt: { conversationId: string; query: string; key: string } | null = null;
  private marker = "";
  private localCancel = false;
  constructor(
    private transport: ResearchTransport,
    private wait = pause,
    private makeKey = () => crypto.randomUUID(),
  ) {}
  getSnapshot = () => this.state;
  getServerSnapshot = () => initial;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish(next: Partial<ResearchState>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((listener) => listener());
  }
  private current(generation: number) {
    return generation === this.generation && !this.abort.signal.aborted;
  }
  isBusy(conversationId: string | null) {
    return this.context?.conversationId === conversationId && this.state.busy;
  }
  matches(userId: string | undefined, conversationId: string | null, incognito: boolean) {
    return (
      this.context?.userId === userId &&
      this.context?.conversationId === conversationId &&
      this.context?.incognito === incognito
    );
  }
  setSelected(value: boolean) {
    if (this.state.available && !this.state.busy && !this.context?.incognito)
      this.publish({ selected: value });
  }
  setContext(context: ResearchContext | null, bridge: ResearchBridge) {
    this.bridge = bridge;
    if (JSON.stringify(context) === JSON.stringify(this.context)) return;
    this.abort.abort();
    this.abort = new AbortController();
    const generation = ++this.generation;
    this.context = context;
    this.attempt = null;
    this.marker = "";
    this.localCancel = false;
    this.state = initial;
    this.publish({});
    if (context && !context.incognito) void this.restore(generation);
  }
  private async restore(generation: number) {
    const context = this.context;
    if (!context) return;
    this.publish({ busy: true, connection: "checking", error: null });
    try {
      const available = await this.transport.capability(this.abort.signal);
      if (!this.current(generation)) return;
      this.publish({ available });
      if (!available || !context.conversationId) {
        this.publish({ busy: false, connection: "idle" });
        return;
      }
      const jobs = await this.transport.list(context.conversationId, this.abort.signal);
      if (!this.current(generation)) return;
      if (jobs.some((job) => job.conversationId !== context.conversationId))
        throw new Error("Wrong research scope");
      const job = jobs.find((item) => !isResearchTerminal(item)) ?? jobs[0];
      if (!job) {
        this.publish({ busy: false, connection: "idle" });
        return;
      }
      this.publish({ job });
      if (isResearchTerminal(job)) await this.finish(job, generation);
      else void this.monitor(job.id, generation);
    } catch {
      if (this.current(generation))
        this.publish({
          error: "restore",
          connection: "idle",
          // Old/disabled backend cannot run research. Only advertised capability blocks unknown active state.
          busy: this.state.available,
        });
    }
  }
  async start(query: string): Promise<boolean> {
    query = query.trim();
    if (
      !query ||
      query.length > 20_000 ||
      query.startsWith("!") ||
      !this.context ||
      this.context.incognito ||
      !this.state.available ||
      !this.state.selected ||
      this.state.busy ||
      !this.bridge
    )
      return false;
    if (this.attempt && this.attempt.query !== query) return false; // Unknown POST: retain key/query until retry.
    const generation = this.generation;
    this.publish({ busy: true, error: null, job: null, resultVisible: null });
    try {
      const conversationId =
        this.attempt?.conversationId ??
        (await this.bridge.prepare((id) => {
          // Adopt before store notifications can run the React context effect.
          if (this.current(generation) && this.context)
            this.context = { ...this.context, conversationId: id };
        }));
      if (!this.current(generation)) return false;
      if (!conversationId) {
        this.publish({ busy: false });
        return false;
      }
      this.context = { ...this.context!, conversationId }; // Adopt new conversation before React effects.
      this.attempt ??= { conversationId, query, key: this.makeKey() };
      const id = await this.transport.create(
        conversationId,
        query,
        this.attempt.key,
        this.abort.signal,
      );
      if (!this.current(generation)) return false;
      let job = parseResearchJob({
        id,
        conversation_id: conversationId,
        query,
        status: "queued",
        created_at: new Date().toISOString(),
      });
      try {
        job = await this.transport.get(id, this.abort.signal);
      } catch {
        /* A successful POST is already accepted; reconcile with polling, never create again. */
      }
      if (!this.current(generation)) return false;
      if (job.conversationId !== conversationId) throw new Error("Wrong research scope");
      this.attempt = null;
      this.publish({ job, selected: false });
      try {
        await this.bridge.refresh(conversationId, null);
      } catch {
        /* Keep the active job locked; final reconciliation retries the persisted path. */
      }
      if (this.current(generation)) {
        if (isResearchTerminal(job)) await this.finish(job, generation);
        else void this.monitor(id, generation);
      }
      return true;
    } catch {
      if (this.current(generation))
        this.publish({ busy: Boolean(this.attempt), error: "create", connection: "idle" });
      return false;
    } finally {
      if (this.current(generation) && !this.context?.conversationId) this.publish({ busy: false });
    }
  }
  private accept(job: ResearchJob, generation: number) {
    if (
      !this.current(generation) ||
      job.conversationId !== this.context?.conversationId ||
      job.id !== this.state.job?.id
    )
      return false;
    if (isResearchTerminal(job)) this.localCancel = false;
    this.publish({
      job: { ...job, cancelRequested: job.cancelRequested || this.localCancel },
      error: null,
    });
    return true;
  }
  private async finish(job: ResearchJob, generation: number) {
    if (!this.current(generation)) return;
    this.publish({ job, connection: "idle", busy: true });
    let refreshed = false;
    try {
      const resultVisible = await this.bridge!.refresh(job.conversationId, job.resultMessageId);
      refreshed = true;
      if (!this.current(generation)) return;
      // Another tab can create a second job in this conversation. Do not unlock it early.
      const jobs = await this.transport.list(job.conversationId, this.abort.signal);
      if (!this.current(generation)) return;
      if (jobs.some((item) => item.conversationId !== job.conversationId))
        throw new Error("Wrong research scope");
      const active = jobs.find((item) => item.id !== job.id && !isResearchTerminal(item));
      if (active) {
        this.marker = "";
        this.localCancel = false;
        this.publish({ job: active, resultVisible: null, busy: true, error: null });
        void this.monitor(active.id, generation);
      } else this.publish({ resultVisible, busy: false, error: null });
    } catch {
      if (this.current(generation))
        this.publish({ error: refreshed ? "restore" : "result", busy: true });
    }
  }
  private async monitor(id: string, generation: number) {
    let polls = 0;
    while (this.current(generation) && this.state.job && !isResearchTerminal(this.state.job)) {
      if (polls % 3 === 0) {
        const streamAbort = new AbortController();
        const parent = this.abort.signal;
        const stop = () => streamAbort.abort();
        parent.addEventListener("abort", stop, { once: true });
        const watchdog = setTimeout(stop, 20_000);
        this.publish({ connection: "events" });
        try {
          await this.transport.events(id, this.marker, streamAbort.signal, (job, marker) => {
            if (this.accept(job, generation)) {
              if (marker) this.marker = marker;
              if (isResearchTerminal(job)) stop();
            }
          });
        } catch {
          /* Polling below reconciles even an abruptly ended SSE snapshot. */
        } finally {
          clearTimeout(watchdog);
          parent.removeEventListener("abort", stop);
          streamAbort.abort();
        }
      }
      if (!this.current(generation)) return;
      if (this.state.job && isResearchTerminal(this.state.job)) break;
      this.publish({ connection: "polling" });
      try {
        const job = await this.transport.get(id, this.abort.signal);
        if (!this.accept(job, generation)) return;
      } catch {
        if (this.current(generation)) this.publish({ error: "connection" });
      }
      polls++;
      if (this.state.job && !isResearchTerminal(this.state.job))
        await this.wait(3000, this.abort.signal);
    }
    if (this.current(generation) && this.state.job && isResearchTerminal(this.state.job))
      await this.finish(this.state.job, generation);
  }
  async cancel() {
    const job = this.state.job,
      generation = this.generation;
    if (!job || isResearchTerminal(job) || job.cancelRequested) return;
    this.localCancel = true;
    this.publish({ job: { ...job, cancelRequested: true }, error: null });
    try {
      await this.transport.cancel(job.id, this.abort.signal);
    } catch {
      if (this.current(generation)) this.localCancel = false;
      if (
        this.current(generation) &&
        this.state.job?.id === job.id &&
        !isResearchTerminal(this.state.job)
      )
        this.publish({ job: { ...this.state.job, cancelRequested: false }, error: "cancel" });
    }
  }
  async retry() {
    if (this.state.error === "create" && this.attempt) {
      this.publish({ selected: true, busy: false });
      return this.start(this.attempt.query);
    }
    if (this.state.error === "cancel") {
      await this.cancel();
      return false;
    }
    if (this.state.error === "result" && this.state.job) {
      await this.finish(this.state.job, this.generation);
      return false;
    }
    if (this.state.error === "restore") await this.restore(this.generation);
    return false;
  }
}
