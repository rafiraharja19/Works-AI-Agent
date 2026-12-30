// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatBubble, ChatMarkdown } from "@/components/chat-markdown";
import { APPEARANCE_STORAGE_KEY, getAppearance, setAppearance } from "@/lib/appearance";
import { parseSource } from "@/lib/settings-index";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../styles.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** Daftar elemen yang berdiri di luar bubble, dibaca dari styles.css agar tes dan tampilan tidak bisa berbeda. */
const outside = /:where\(:not\((div:not\(\[data-chat-section\]\)[^)]*\[data-media\])\)\)/.exec(css)?.[1];

const MIXED = [
  "Intro text with `code`.",
  "## Heading",
  "- item\n\n  ```js\n  const a = 1;\n  ```",
  "> quote",
  "| a | b |\n|---|---|\n| 1 | 2 |",
  "```py\nprint(1)\n```",
  "![beach](https://example.com/a.png)",
  "> [!NOTE]\n> careful",
  "Outro.",
].join("\n\n");

function pieces(text: string, streaming = false) {
  const { container } = render(
    <ChatBubble role="bot">
      <ChatMarkdown text={text} streaming={streaming} />
    </ChatBubble>,
  );
  expect(container.querySelector("[data-bot-bubble] > [data-chat-md].chat-prose")).not.toBeNull();
  const children = Array.from(container.querySelector(".chat-prose")!.children);
  return children.map((el) => `${el.matches(outside!) ? "out" : "in"}:${el.tagName.toLowerCase()}`);
}

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

afterEach(() => {
  window.localStorage.removeItem(APPEARANCE_STORAGE_KEY);
  document.documentElement.removeAttribute("data-answers");
});

describe("Answers: Bubble (38.2x)", () => {
  it("setelan: bawaan plain tanpa atribut, bubble memasang data-answers, masuk pencarian", () => {
    expect(getAppearance().answers).toBe("plain");
    setAppearance({ answers: "bubble" });
    expect(document.documentElement.getAttribute("data-answers")).toBe("bubble");
    setAppearance({ answers: "plain" });
    expect(document.documentElement.hasAttribute("data-answers")).toBe(false);
    expect(parseSource(read("./settings/appearance-section.tsx")).options).toContain("Answers");
  });

  it("pembagian potongan: teks di dalam, tabel/kode/gambar/kartu di luar, daftar berkode utuh", () => {
    expect(outside).toBeTruthy();
    expect(pieces(MIXED)).toEqual(["in:p", "in:h2", "in:ul", "in:blockquote", "out:div", "out:div", "out:p", "out:div", "in:p"]);
  });

  it("teks kosong atau hanya spasi tidak menghasilkan potongan", () => {
    expect(pieces("  \n\n  ")).toEqual([]);
  });

  it("aliran: blok progresif tetap anak langsung satu .chat-prose, pembagiannya sama dengan jawaban selesai", () => {
    const text = "Intro.\n\nSecond.\n\n| a |\n|---|\n| 1 |\n\nOutro.";
    expect(pieces(text, true)).toEqual(pieces(text));
  });

  it("mode Plain tidak tersentuh: semua aturan jawaban bubble di bawah :root[data-answers=bubble]", () => {
    const selectors = css.split(/[{}]/).filter((part) => /data-(bot-bubble|side-chat-answer)/.test(part));
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      for (const one of selector.trim().split(/,\s*\n/)) expect(one).toContain(':root[data-answers="bubble"]');
    }
  });

  it("bubble pengguna #d4d4d4 hanya di tema gelap tanpa kontras tinggi, teks >= 4.5:1", () => {
    const rule = /(:root:not\(\[data-theme="light"\], \[data-theme="tasku-light"\], \[data-contrast="more"\]\) \[data-user-bubble\]:not\(\[role="alert"\]\))\s*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    expect(css).toMatch(/@media not all and \(prefers-contrast: more\)\s*\{\s*:root:not\(\[data-theme="light"\], \[data-theme="tasku-light"\], \[data-contrast="more"\]\) \[data-user-bubble\]/);
    const value = (name: string) => new RegExp(`(?<![\\w-])${name}:\\s*(#[0-9a-f]{6})`).exec(rule![2]!)![1]!;
    const lum = (hex: string) =>
      [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
    const bg = value("background-color");
    expect(bg).toBe("#d4d4d4");
    for (const name of ["color", "--fg", "--muted"]) {
      expect((lum(bg) + 0.05) / (lum(value(name)) + 0.05), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("sambungan antarpotongan ditumpuk 1 px, kecuali awal bubble (tanpa garis celah)", () => {
    expect(css).toMatch(/box-shadow: 0 -1px 0 var\(--bg-elev-2\);/);
    expect(css).toMatch(/:first-child,[^{}]*\{[^}]*box-shadow: none;/);
  });

  it("akhir bubble memberi jarak garis kutipan; hr di awal bubble tidak menempel tepi atas", () => {
    expect(css).toMatch(/inset: var\(--bubble-gap\) auto var\(--bubble-end, 0px\) 1rem;/);
    expect(css).toMatch(/:last-child,[^{}]*\{[^}]*--bubble-end: 0\.75rem;/);
    expect(css).toMatch(/& > hr:first-child,[^{}]*\+ hr \{\s*height: 2rem;/);
  });

  it("contoh Answers di Settings menjorok sama dengan baris kartu", () => {
    expect(read("./settings/appearance-section.tsx")).toMatch(/aria-label="Answers example" className="mx-5 /);
  });
});
