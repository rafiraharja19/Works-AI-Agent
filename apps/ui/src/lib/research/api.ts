import { CHAT_API_BASE, getAuthHeaders } from "@/lib/chat-sse";
import { parseResearchJob, type ResearchJob } from "./types";

export type ResearchTransport = {
  capability(signal: AbortSignal): Promise<boolean>;
  list(conversationId: string, signal: AbortSignal): Promise<ResearchJob[]>;
  get(id: string, signal: AbortSignal): Promise<ResearchJob>;
  create(conversationId: string, query: string, key: string, signal: AbortSignal): Promise<string>;
  cancel(id: string, signal: AbortSignal): Promise<void>;
  events(
    id: string,
    lastId: string,
    signal: AbortSignal,
    onJob: (job: ResearchJob, marker: string) => void,
  ): Promise<void>;
};

/** Incremental SSE framing, including CRLF, multiline data and split UTF-8 chunks. */
export class ResearchEventParser {
  private buffer = "";
  push(chunk: string): Array<{ marker: string; job: ResearchJob }> {
    this.buffer += chunk;
    if (this.buffer.length > 1_000_000) throw new Error("Research event too large");
    const frames: Array<{ marker: string; job: ResearchJob }> = [];
    let boundary: RegExpExecArray | null;
    while ((boundary = /\r?\n\r?\n/.exec(this.buffer))) {
      const frame = this.buffer.slice(0, boundary.index);
      this.buffer = this.buffer.slice(boundary.index + boundary[0].length);
      const lines = frame.split(/\r?\n/);
      const data = lines
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n");
      if (!data) continue;
      const marker =
        lines
          .find((line) => line.startsWith("id:"))
          ?.slice(3)
          .trim() ?? "";
      frames.push({ marker, job: parseResearchJob(JSON.parse(data)) });
    }
    return frames;
  }
}

export function createResearchTransport(
  fetcher: typeof fetch = fetch,
  auth = getAuthHeaders,
  base = CHAT_API_BASE,
): ResearchTransport {
  async function request(path: string, signal: AbortSignal, body?: unknown) {
    const response = await fetcher(base + path, {
      method: body === undefined ? "GET" : "POST",
      signal,
      headers: {
        ...(await auth()),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error("Research request failed (" + response.status + ")");
    return response.json() as Promise<Record<string, unknown>>;
  }
  return {
    async capability(signal) {
      const response = await fetcher(base + "/health", { signal });
      if (!response.ok) throw new Error("Research capability unavailable");
      const data = await response.json();
      return data?.features?.deep_research === true;
    },
    async list(id, signal) {
      const data = await request("/api/research?conversation_id=" + encodeURIComponent(id), signal);
      if (!Array.isArray(data.jobs)) throw new Error("Invalid research discovery");
      return data.jobs.map(parseResearchJob);
    },
    async get(id, signal) {
      return parseResearchJob(await request("/api/research/" + encodeURIComponent(id), signal));
    },
    async create(conversationId, query, key, signal) {
      const data = await request("/api/research", signal, {
        conversation_id: conversationId,
        query,
        idempotency_key: key,
      });
      if (typeof data.job_id !== "string" || !data.job_id) throw new Error("Invalid research job");
      return data.job_id;
    },
    async cancel(id, signal) {
      await request("/api/research/" + encodeURIComponent(id) + "/cancel", signal, {});
    },
    async events(id, lastId, signal, onJob) {
      const response = await fetcher(base + "/api/research/" + encodeURIComponent(id) + "/events", {
        signal,
        headers: {
          ...(await auth()),
          Accept: "text/event-stream",
          ...(lastId ? { "Last-Event-ID": lastId } : {}),
        },
      });
      if (
        !response.ok ||
        !response.body ||
        !response.headers.get("content-type")?.includes("text/event-stream")
      )
        throw new Error("Research stream unavailable");
      const reader = response.body.getReader(),
        decoder = new TextDecoder(),
        parser = new ResearchEventParser();
      try {
        while (!signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          for (const frame of parser.push(decoder.decode(value, { stream: true })))
            onJob(frame.job, frame.marker);
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    },
  };
}
