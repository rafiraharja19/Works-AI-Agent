import { useState, type UIEvent } from "react";
import { Button } from "@/components/ui/button";
import { CodeView } from "@/components/code-view";
import { diffLanguage } from "@/components/chat-diff-view";
import { cn } from "@/lib/utils";
import { parseDiff } from "@/components/question-card/command-highlight";

/** Bingkai kartu izin (mockup 9.9a-m): blok `CodeView` bertema kode, tinggi maks 128 px, gradien pudar di dasar, ringkasan + Copy di bawah. */
function Frame({ label, children, summary, copyText, scrollable }: { label: string; children: (onScroll: (event: UIEvent<HTMLPreElement>) => void) => React.ReactNode; summary: string; copyText: string; scrollable: boolean }) {
  const [atEnd, setAtEnd] = useState(false);
  const onScroll = (event: UIEvent<HTMLPreElement>) => {
    const el = event.currentTarget;
    setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  };
  return (
    <div data-detail="">
      <div className="relative min-w-0">
        {children(onScroll)}
        {scrollable ? <div aria-hidden="true" className={cn("pointer-events-none absolute inset-x-0 bottom-2 h-4 rounded-b-control bg-linear-to-b from-transparent to-surface transition-opacity duration-(--duration-fast)", atEnd && "opacity-0")} /> : null}
      </div>
      <div className="mb-2 mt-1 flex items-center justify-between text-footnote text-muted-foreground">
        <span>{summary}</span>
        <Button variant="plain" size="sm" className="h-5 px-1 font-normal text-accent-link hover:bg-transparent" onClick={() => void navigator.clipboard?.writeText(copyText)}>
          Copy
        </Button>
      </div>
    </div>
  );
}

// Perintah: PowerShell bila ada variabel `$x` atau cmdlet Kata-Kata (aplikasi desktop Windows), selain itu bash.
const shellLanguage = (text: string) => (/\$[A-Za-z_]|[A-Z][a-z]+-[A-Z][A-Za-z]+/.test(text) ? "powershell" : "bash");

export function CommandBlock({ text }: { text: string }) {
  const code = text.replace(/\n$/, "");
  const count = code.split("\n").length;
  return (
    <Frame label="Command" summary={`${count} ${count === 1 ? "line" : "lines"}`} copyText={text} scrollable={count > 6}>
      {(onScroll) => <CodeView variant="card" code={code} language={shellLanguage(code)} maxHeight={128} label="Command" onScroll={onScroll} />}
    </Frame>
  );
}

export function DiffBlock({ diff }: { diff: string }) {
  const rows = parseDiff(diff);
  const added = rows.filter((row) => row.sign === "+").length;
  const removed = rows.filter((row) => row.sign === "−").length;
  return (
    <Frame label="Proposed changes" summary={`+${added} −${removed} lines`} copyText={diff} scrollable={rows.length > 6}>
      {(onScroll) => <CodeView variant="card" unifiedDiff code={diff} language={diffLanguage(diff)} maxHeight={128} label="Proposed changes" onScroll={onScroll} />}
    </Frame>
  );
}
