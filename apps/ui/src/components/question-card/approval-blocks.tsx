import { useState, type UIEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parseDiff, tokenizeLine, TOKEN_CLASS } from "@/components/question-card/command-highlight";

/** Blok kode bergaya editor kartu izin (mockup 0.2): nomor baris sticky, tanpa garis antar baris, tinggi maks 128 px, gradien pudar di dasar. */
const gutter = "sticky left-0 flex shrink-0 gap-2.5 border-r-[0.5px] border-border bg-surface px-2.5 text-muted-foreground select-none";

function Frame({ label, children, summary, copyText, scrollable }: { label: string; children: React.ReactNode; summary: string; copyText: string; scrollable: boolean }) {
  const [atEnd, setAtEnd] = useState(false);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  };
  return (
    <div data-detail="">
      <div className="relative min-w-0">
        <div tabIndex={0} aria-label={label} onScroll={onScroll} className="thin max-h-32 overflow-auto rounded-control bg-surface pb-2.5 font-mono text-footnote leading-5">
          <div className="w-max min-w-full">{children}</div>
        </div>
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

export function CommandBlock({ text }: { text: string }) {
  const lines = text.replace(/\n$/, "").split("\n");
  const width = `${Math.max(2, String(lines.length).length)}ch`;
  return (
    <Frame label="Command" summary={`${lines.length} ${lines.length === 1 ? "line" : "lines"}`} copyText={text} scrollable={lines.length > 6}>
      {lines.map((line, index) => (
        <div key={index} className="flex h-5">
          <span className={gutter}>
            <span className="relative text-right" style={{ minWidth: width }}>{index + 1}</span>
          </span>
          <span className="whitespace-pre px-2.5">
            {tokenizeLine(line).map((token, i) => (
              <span key={i} className={TOKEN_CLASS[token.kind]}>{token.text}</span>
            ))}
          </span>
        </div>
      ))}
    </Frame>
  );
}

export function DiffBlock({ diff }: { diff: string }) {
  const rows = parseDiff(diff);
  const added = rows.filter((row) => row.sign === "+").length;
  const removed = rows.filter((row) => row.sign === "−").length;
  const width = `${Math.max(2, ...rows.flatMap((row) => [row.oldNo, row.newNo]).map((n) => String(n ?? "").length))}ch`;
  return (
    <Frame label="Proposed changes" summary={`+${added} −${removed} lines`} copyText={diff} scrollable={rows.length > 6}>
      {rows.map((row, index) => {
        const tint = row.sign === "+" ? "bg-status-success-bg" : row.sign === "−" ? "bg-status-danger-bg" : "";
        return (
          <div key={index} className={cn("flex h-5", tint)}>
            <span className={gutter}>
              {tint ? <span aria-hidden="true" className={cn("absolute inset-0", tint)} /> : null}
              <span className="relative text-right" style={{ minWidth: width }}>{row.oldNo ?? ""}</span>
              <span className="relative text-right" style={{ minWidth: width }}>{row.newNo ?? ""}</span>
            </span>
            <span className={cn("whitespace-pre px-2.5", row.sign === "+" ? "text-success-text" : row.sign === "−" ? "text-destructive-text" : "text-muted-foreground")}>
              <span className="inline-block w-[2ch]">{row.sign === " " ? "" : row.sign}</span>
              {row.text}
            </span>
          </div>
        );
      })}
    </Frame>
  );
}
