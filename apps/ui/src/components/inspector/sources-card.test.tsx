// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { CitationChip } from "@/components/citation-chip";
import { SourcesCard } from "@/components/inspector/sources-card";
import type { ChatMessage } from "@/lib/chat-store";
import type { WebSource } from "@/lib/chat-sse";
import { setHighlightedSource } from "@/lib/source-highlight";

afterEach(() => {
  cleanup();
  setHighlightedSource(null);
});

const source = (n: number, extra: Partial<WebSource> = {}): WebSource => ({
  title: `Judul ${n}`,
  url: `https://s${n}.example/a`,
  domain: `s${n}.example`,
  snippet: "",
  favicon: "",
  n,
  ...extra,
});
const bot = (id: string, webSources?: WebSource[]) => ({ id, role: "bot", text: "jawaban", webSources }) as unknown as ChatMessage;

describe("SourcesCard (14b.5f)", () => {
  it("memakai jawaban terakhir yang punya sumber; tautan aman", () => {
    render(<SourcesCard messages={[bot("a", [source(1)]), bot("b", [source(2), source(3)]), bot("c")]} />);
    expect(screen.getByRole("region", { name: "Sources" })).toBeTruthy();
    expect(screen.queryByText("Judul 1")).toBeNull();
    const link = screen.getByText("Judul 2").closest("a");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link?.getAttribute("target")).toBe("_blank");
  });

  it("disembunyikan tanpa sumber", () => {
    render(<SourcesCard messages={[bot("a")]} />);
    expect(screen.queryByRole("region", { name: "Sources" })).toBeNull();
  });

  it("sorotan dua arah: chip menyorot baris kartu dan sebaliknya", () => {
    const s = source(2);
    render(
      <>
        <CitationChip source={s} num={2} />
        <SourcesCard messages={[bot("b", [s])]} />
      </>,
    );
    const chip = document.querySelector("[data-cite]") as HTMLElement;
    const row = document.querySelector("[data-source]") as HTMLElement;
    fireEvent.mouseEnter(chip);
    expect(row.hasAttribute("data-active")).toBe(true);
    fireEvent.mouseLeave(chip);
    expect(row.hasAttribute("data-active")).toBe(false);
    fireEvent.focus(row);
    expect(chip.hasAttribute("data-active")).toBe(true);
  });

  it("accordion sumber di bawah jawaban dihapus", () => {
    const item = readFileSync(new NodeURL("../chat-message-item.tsx", import.meta.url), "utf8");
    expect(item.includes("ChatWebSourcePanel")).toBe(false);
  });
});
