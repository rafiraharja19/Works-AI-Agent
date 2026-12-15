/** "From side chat" card carried by a main chat message (`messages.side_card`, Fase 34.2 / D-6, D-12). */
export type SideCard = {
  title: string;
  tabTitle: string | null;
  content: string;
  files: string[];
  filesMore: number;
  sideChatId: string;
  /** `true` when the content came from an untrusted source (web); shown with a marker (D-12). */
  untrusted: boolean;
};

/** Raw `side_card` (object or JSON string) -> card; anything malformed is ignored so old messages render as before. */
export function parseSideCard(value: unknown): SideCard | undefined {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  if (!raw || typeof raw !== "object") return undefined;
  const card = raw as Record<string, unknown>;
  if (typeof card.content !== "string" || typeof card.side_chat_id !== "string") return undefined;
  const origin = card.origin && typeof card.origin === "object" ? (card.origin as { untrusted?: unknown }) : {};
  return {
    title: typeof card.title === "string" ? card.title : "",
    tabTitle: typeof card.tab_title === "string" ? card.tab_title : null,
    content: card.content,
    files: Array.isArray(card.files) ? card.files.filter((file): file is string => typeof file === "string") : [],
    filesMore: typeof card.files_more === "number" ? card.files_more : 0,
    sideChatId: card.side_chat_id,
    untrusted: origin.untrusted === true,
  };
}
