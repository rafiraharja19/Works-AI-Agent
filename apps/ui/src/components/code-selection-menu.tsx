import { useRef, useState, type ReactNode } from "react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { addTextToChat } from "@/lib/add-to-chat";

type Picked = { text: string; from: number | null; to: number | null };

function lineOf(node: Node | null): number | null {
  const el = node instanceof Element ? node : node?.parentElement;
  const value = el?.closest("[data-line]")?.getAttribute("data-line");
  return value ? Number(value) : null;
}

/** Seleksi teks di dalam `root` beserta rentang baris `data-line` (CodeView). Null bila kosong atau di luar `root`. */
export function pickSelection(root: HTMLElement | null): Picked | null {
  const selection = window.getSelection();
  if (!root || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const text = selection.toString();
  if (!text.trim()) return null;
  const a = lineOf(selection.anchorNode);
  const b = lineOf(selection.focusNode);
  const lines = a !== null && b !== null ? [a, b].sort((x, y) => x - y) : [null, null];
  return { text, from: lines[0] ?? null, to: lines[1] ?? null };
}

/** Menu klik-kanan pada kode (34.10b): "Add to chat" membawa seleksi (dengan rentang baris) ke composer; tidak terkirim sebelum Send. */
export function CodeSelectionMenu({ name, runtimeKey, children }: { name: string; runtimeKey?: string; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div ref={rootRef} onContextMenu={() => setPicked(pickSelection(rootRef.current))}>
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          disabled={!picked}
          onSelect={() => {
            if (!picked) return;
            const detail = picked.from === null ? "" : picked.from === picked.to ? `line ${picked.from}` : `lines ${picked.from}-${picked.to}`;
            addTextToChat("code", name, picked.text, detail, runtimeKey);
          }}
        >
          Add to chat
        </ContextMenuItem>
        <ContextMenuItem disabled={!picked} onSelect={() => void navigator.clipboard.writeText(picked?.text ?? "").catch(() => undefined)}>
          Copy
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
