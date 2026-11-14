import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, PaneHeading, Row, pageInput } from "@/components/kit";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { searchMessageContents, searchConversationTitles } from "@/lib/conversations";
import { loadConversation } from "@/lib/chat-store";
import { splitHighlight } from "@/lib/knowledge-api";

export function SearchTab() {
  const navigate = useNavigate();
  const uid = useId();
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const messages = useQuery({ queryKey: ["search-messages", query], queryFn: () => searchMessageContents(query, 30), enabled: Boolean(query) });
  const titles = useQuery({ queryKey: ["search-titles", query], queryFn: () => searchConversationTitles(query, 10), enabled: Boolean(query) });

  function open(conversationId: string, messageId?: string) {
    void loadConversation(conversationId, messageId);
    void navigate({ to: "/chat" });
  }

  return (
    <div>
      <PaneHeading>
        Search conversations <span className="font-normal">· Finds words in every message, including archived conversations. Searched on this computer.</span>
      </PaneHeading>
      <PaneCard>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(draft.trim());
          }}
        >
          <FormRow label="Words to find" htmlFor={`${uid}-q`}>
            <input id={`${uid}-q`} className={pageInput} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="invoice, flight, recipe" autoFocus />
          </FormRow>
          <PaneBlock className="flex flex-wrap justify-end gap-2">
            <Button type="submit" size="page" disabled={!draft.trim()}>
              Search
            </Button>
          </PaneBlock>
        </form>
      </PaneCard>
      {query ? (
        <>
          <PaneHeading>Titles</PaneHeading>
          <PaneCard>
            <section aria-label="Matching conversation titles">
              <PaneQuery query={titles}>
                {titles.data && titles.data.length > 0 ? (
                  titles.data.map((match) => (
                    <Row key={match.conversationId} label={<span className="break-words">{match.title ?? "Untitled"}</span>} description={match.archived ? <Badge>Archived</Badge> : undefined}>
                      <Button size="page" variant="secondary" onClick={() => open(match.conversationId)}>
                        Open
                      </Button>
                    </Row>
                  ))
                ) : (
                  <PaneBlock>
                    <p className="text-muted-foreground">No title matches.</p>
                  </PaneBlock>
                )}
              </PaneQuery>
            </section>
          </PaneCard>
          <PaneHeading>Messages</PaneHeading>
          <PaneCard>
            <section aria-label="Matching messages">
              <PaneQuery query={messages}>
                {messages.data && messages.data.length > 0 ? (
                  messages.data.map((match) => (
                    <Row
                      key={match.messageId}
                      label={
                        <span className="block break-words">
                          {splitHighlight(match.snippet ?? match.content.slice(0, 200)).map((part, index) =>
                            part.mark ? (
                              <mark key={index} className="rounded bg-accent/30 px-0.5 text-foreground">
                                {part.text}
                              </mark>
                            ) : (
                              <span key={index}>{part.text}</span>
                            ),
                          )}
                        </span>
                      }
                      description={
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">{match.title ?? "Untitled"}</span>
                          <Badge>{match.role === "assistant" ? "Works" : "You"}</Badge>
                          {match.archived ? <Badge>Archived</Badge> : null}
                          <span>{new Date(match.createdAt).toLocaleString()}</span>
                        </span>
                      }
                    >
                      <Button size="page" variant="secondary" onClick={() => open(match.conversationId, match.messageId)}>
                        Open conversation
                      </Button>
                    </Row>
                  ))
                ) : (
                  <PaneBlock>
                    <EmptyState icon={SearchX}>No messages match “{query}”.</EmptyState>
                  </PaneBlock>
                )}
              </PaneQuery>
            </section>
          </PaneCard>
        </>
      ) : null}
    </div>
  );
}
