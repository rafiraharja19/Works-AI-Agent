/** Penampil teks, kode, dan Markdown yang dipakai bersama modal pratinjau dan tab berkas. CSV memakai `ChatTablePreview`. */
import { ChatMarkdown } from "@/components/chat-markdown";
import { CodeSelectionMenu } from "@/components/code-selection-menu";
import { CodeView } from "@/components/code-view";
import { normalizeCodeLanguage } from "@/lib/code-block-meta";
import { cn } from "@/lib/utils";

const CARD = "mx-auto w-full max-w-(--chat-column-width) rounded-lg border-hairline";

type ViewerProps = { text: string; name: string; lineNumbers: boolean; className?: string };

export function MarkdownViewer({ text, name, lineNumbers, source, className }: ViewerProps & { source: boolean }) {
  if (source) {
    return (
      <CodeView
        code={text.replace(/\n$/, "")}
        language="markdown"
        lineNumbers={lineNumbers}
        wrap
        label={name}
        className={cn(CARD, className)}
      />
    );
  }
  return (
    <article className={cn(CARD, "bg-background p-5", className)}>
      <ChatMarkdown text={text} />
    </article>
  );
}

export function CodeViewer({ text, name, lineNumbers, className }: ViewerProps) {
  return (
    <CodeSelectionMenu name={name}>
      <CodeView
        code={text.replace(/\n$/, "")}
        language={normalizeCodeLanguage(name.includes(".") ? name.split(".").pop() : undefined)}
        lineNumbers={lineNumbers}
        wrap
        label={name}
        className={cn(CARD, className)}
      />
    </CodeSelectionMenu>
  );
}
