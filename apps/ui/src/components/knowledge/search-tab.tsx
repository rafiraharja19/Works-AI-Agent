import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, QueryState, inputClass } from "@/components/kit";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { searchMessageContents, searchConversationTitles } from "@/lib/conversations";
import { loadConversation } from "@/lib/chat-store";
import { splitHighlight } from "@/lib/knowledge-api";

export function SearchTab() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const messages = useQuery({ queryKey: ["search-messages", query], queryFn: () => searchMessageContents(query, 30), enabled: Boolean(query) });
  const titles = useQuery({ queryKey: ["search-titles", query], queryFn: () => searchConversationTitles(query, 10), enabled: Boolean(query) });

  function open(conversationId: string, messageId?: string) {
    void loadConversation(conversationId, messageId);
    void navigate({ to: "/chat" });
  }

  return (
    <Card title="Search conversations" description="Finds words in every message you and the agent exchanged, including archived conversations. Everything is searched on this computer.">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(draft.trim());
        }}
      >
        <Field label="Words to find" className="flex-1 basis-56">
          <input className={inputClass} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. invoice, flight, recipe" autoFocus />
        </Field>
        <Button type="submit" disabled={!draft.trim()}>
          Search
        </Button>
      </form>
      {query ? (
        <div className="mt-4 flex flex-col gap-4">
          <section aria-label="Matching conversation titles">
            <h3 className="text-body font-semibold">Titles</h3>
            <QueryState query={titles}>
              {titles.data && titles.data.length > 0 ? (
                <ul className="mt-1 divide-y divide-border">
                  {titles.data.map((match) => (
                    <li key={match.conversationId} className="flex items-center gap-2 py-2">
                      <span className="min-w-0 flex-1 break-words text-body">{match.title ?? "Untitled"}</span>
                      {match.archived ? <Badge>Archived</Badge> : null}
                      <Button size="sm" variant="secondary" onClick={() => open(match.conversationId)}>
                        Open
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-body text-muted-foreground">No title matches.</p>
              )}
            </QueryState>
          </section>
          <section aria-label="Matching messages">
            <h3 className="text-body font-semibold">Messages</h3>
            <QueryState query={messages}>
              {messages.data && messages.data.length > 0 ? (
                <ul className="mt-1 divide-y divide-border">
                  {messages.data.map((match) => (
                    <li key={match.messageId} className="py-3">
                      <div className="flex flex-wrap items-center gap-2 text-footnote text-muted-foreground">
                        <span className="font-semibold text-foreground">{match.title ?? "Untitled"}</span>
                        <Badge>{match.role === "assistant" ? "Works" : "You"}</Badge>
                        {match.archived ? <Badge>Archived</Badge> : null}
                        <span>{new Date(match.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-1 break-words text-body">
                        {splitHighlight(match.snippet ?? match.content.slice(0, 200)).map((part, index) =>
                          part.mark ? (
                            <mark key={index} className="rounded bg-accent/30 px-0.5 text-foreground">
                              {part.text}
                            </mark>
                          ) : (
                            <span key={index}>{part.text}</span>
                          ),
                        )}
                      </p>
                      <Button size="sm" variant="secondary" className="mt-1" onClick={() => open(match.conversationId, match.messageId)}>
                        Open conversation
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={SearchX}>No messages match “{query}”.</EmptyState>
              )}
            </QueryState>
          </section>
        </div>
      ) : null}
    </Card>
  );
}
