// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormRow, PaneCard, PaneHeading, PaneRow, Row } from "@/components/kit";
import { PaneBlock, PaneNote } from "@/components/settings/pane-form";

afterEach(cleanup);
const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
const classes = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(/\s+/);
const has = (el: Element | null | undefined, list: string) => expect(classes(el)).toEqual(expect.arrayContaining(list.split(" ")));
const hasNone = (el: Element | null | undefined, pattern: RegExp) => expect(classes(el).filter((name) => pattern.test(name))).toEqual([]);

describe("PaneCard (E2, K1)", () => {
  it("berjudul: judul di luar badan kartu, badan membawa radius 14, garis 1 px, latar", () => {
    const { container } = render(
      <PaneCard title="Keys" note="Stored on this computer." badge={<span>On</span>} actions={<button type="button">Add</button>} id="keys">
        <Row label="L" />
      </PaneCard>,
    );
    const section = container.querySelector("section");
    expect(section?.id).toBe("keys");
    has(section, "pane-card pane-group flex flex-col gap-3");
    hasNone(section, /^(bg-|border|rounded|overflow)/);

    const header = section?.querySelector(":scope > header");
    expect(header?.hasAttribute("data-card-head")).toBe(true);
    has(header, "flex items-end gap-3");

    // pane-nav.tsx membaca `section > header h2`; lencana dan catatan tidak boleh ikut ke teks judul.
    const h2 = container.querySelector("section > header h2");
    expect(h2?.textContent).toBe("Keys");
    has(h2, "font-semibold leading-[1.4] text-(length:--pane-card-title,var(--text-headline))");

    const note = screen.getByText("Stored on this computer.");
    expect(note.tagName).toBe("P");
    has(note, "text-footnote text-muted-foreground");
    expect(header?.textContent).not.toContain("·");
    expect(header?.lastElementChild?.textContent).toBe("Add");

    const body = section?.querySelector(":scope > [data-card-body]");
    has(body, "overflow-hidden isolate rounded-card border border-border bg-grouped-card empty:hidden");
    expect(body?.querySelector(".card-row")).not.toBeNull();
  });

  it("tanpa judul: tanpa header dan tanpa jarak sendiri; kartu kosong punya badan :empty", () => {
    const { container } = render(<PaneCard>{null}</PaneCard>);
    const section = container.querySelector("section");
    has(section, "pane-card");
    hasNone(section, /^(pane-group|mb-)/);
    expect(section?.querySelector("header")).toBeNull();
    expect(section?.querySelector("[data-card-body]")?.matches(":empty")).toBe(true);
  });
});

describe("baris kartu (E2)", () => {
  const row = "card-row mx-5 border-t border-border py-[9px] min-h-11 text-callout first:border-t-0";

  it("Row, PaneRow, FormRow menjorok sendiri, label 500", () => {
    const { container } = render(
      <>
        <Row label="A" />
        <PaneRow label="B" hint="h" />
        <FormRow label="C">
          <input />
        </FormRow>
      </>,
    );
    const rows = container.querySelectorAll(".card-row");
    expect(rows).toHaveLength(3);
    for (const el of rows) {
      has(el, row);
      hasNone(el, /^px-/);
      has(el.querySelector("label"), "font-medium");
    }
  });

  it("PaneNote dan PaneBlock menjorok sama, tanpa padding samping ganda", () => {
    const { container } = render(
      <>
        <PaneNote>n</PaneNote>
        <PaneBlock>b</PaneBlock>
      </>,
    );
    for (const el of container.children) {
      has(el, "mx-5 border-t border-border first:border-t-0");
      hasNone(el, /^px-/);
    }
  });
});

describe("PaneHeading (E2)", () => {
  it("judul h2 dan catatan <p> di bawahnya, tanpa padding samping", () => {
    const { container } = render(<PaneHeading note="Explains it.">Memory</PaneHeading>);
    const box = container.firstElementChild;
    has(box, "pane-group pane-head mb-3 flex flex-col gap-1");
    hasNone(box, /^px-/);
    const h2 = box?.querySelector(":scope > h2");
    expect(h2?.textContent).toBe("Memory");
    has(h2, "font-semibold text-foreground");
    const note = box?.querySelector(":scope > p");
    expect(note?.textContent).toBe("Explains it.");
    has(note, "text-footnote leading-[1.35] text-muted-foreground");
  });
});

describe("baris klik (K2)", () => {
  it("onClick membuat seluruh baris satu tombol", () => {
    const onClick = vi.fn();
    const { container } = render(
      <Row label="Open" description="More" onClick={onClick}>
        <span>›</span>
      </Row>,
    );
    const box = container.firstElementChild;
    has(box, "card-row card-link mx-5 min-h-11 border-t");
    const button = screen.getByRole("button");
    expect(button.parentElement).toBe(box);
    expect(button.getAttribute("type")).toBe("button");
    has(button, "w-full");
    fireEvent.click(button);
    fireEvent.click(screen.getByText("More"));
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("urutan fokus papan ketik mengikuti urutan baris; tanpa tabindex dan tanpa cincin fokus (KC-1)", () => {
    const { container } = render(
      <>
        <Row label="One" onClick={() => {}} />
        <Row label="Two" onClick={() => {}} />
      </>,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["One", "Two"]);
    for (const button of buttons) {
      expect(button.hasAttribute("tabindex")).toBe(false);
      button.focus();
      expect(document.activeElement).toBe(button);
    }
    expect(container.innerHTML).not.toMatch(/focus(-visible)?:(ring|outline)/);
  });

  it("tanpa onClick tidak ada tombol", () => {
    const { container } = render(<Row label="L" />);
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector(".card-link")).toBeNull();
  });
});

describe("CSS kartu (E2)", () => {
  it("token radius 14", () => {
    expect(css).toMatch(/--radius-card:\s*14px/);
  });

  it("jarak 12/40 hanya di satu tempat; row-gap tanpa layer agar menang atas gap-*", () => {
    expect(css).toMatch(/^:where\(\.settings-scale, \.page-scale\) \.flex-col:has\(> \.pane-group\)\s*\{\s*row-gap:\s*0;\s*\}/m);
    expect(css).toMatch(/:where\(\.flex-col:has\(> \.pane-group\)\) > :where\(:not\(\.pane-head\) \+ \*\)\s*\{\s*margin-top:\s*0\.75rem;/);
    expect(css).toMatch(/:where\(\.pane-card\) \+ \*\s*\{\s*margin-top:\s*0\.75rem;/);
    expect(css).toMatch(/\* \+ \.pane-group\s*\{\s*margin-top:\s*2\.5rem;/);
  });

  it("row-gap hanya mengenai induk langsung berkolom, di dalam Settings atau halaman", () => {
    const group = (
      <>
        <PaneHeading>H</PaneHeading>
        <PaneCard>
          <Row label="L" />
        </PaneCard>
      </>
    );
    const { container } = render(
      <div id="shell" className="flex flex-col gap-6">
        <div id="outside" className="flex flex-col gap-6">
          {group}
        </div>
        <div className="settings-scale">
          <div id="settings" className="flex flex-col gap-6">
            {group}
          </div>
          <div id="untitled" className="flex flex-col gap-6">
            <PaneCard>
              <Row label="L" />
            </PaneCard>
          </div>
          <div id="row" className="flex gap-6">
            <PaneCard title="T">
              <Row label="L" />
            </PaneCard>
          </div>
        </div>
        <div className="page-scale flex flex-col" id="page">
          {group}
        </div>
      </div>,
    );
    const hit = [...container.querySelectorAll(":is(.settings-scale, .page-scale) .flex-col:has(> .pane-group)")];
    expect(hit.map((el) => el.id)).toEqual(["settings"]);
  });

  it("K2: sorotan melebar 20 px ke tepi kartu, --fg 5%, garis atas hilang saat hover", () => {
    expect(css).toMatch(/\.card-link > button::before\s*\{[^}]*inset:\s*0 -20px/);
    expect(css).toMatch(/\.card-link > button:hover::before\s*\{[^}]*color-mix\(in srgb, var\(--fg\) 5%, transparent\)/);
    expect(css).toMatch(/\.card-link:hover,\s*\.card-link:hover \+ \*\s*\{\s*border-top-color:\s*transparent;/);
  });
});
