// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactTable } from "@/components/chat-artifact-table";

afterEach(cleanup);

const SRC = join(import.meta.dirname);
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [full] : [];
  });
}

/** Opening tag JSX `<tag ...>` lengkap (kurung kurawal di atribut, mis. `onChange={(e) => ...}`, tidak memutus tag). */
function openingTags(source: string, tag: string): string[] {
  const tags: string[] = [];
  const pattern = new RegExp(`<${tag}(?=[\\s/>])`, "g");
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    let depth = 0;
    let index = match.index;
    for (; index < source.length; index += 1) {
      const char = source[index];
      if (char === "{") depth += 1;
      else if (char === "}") depth -= 1;
      else if (char === ">" && depth === 0 && source[index - 1] !== "=") break;
    }
    tags.push(source.slice(match.index, index + 1));
  }
  return tags;
}

describe("14.5-a: kontrol punya nama aksesibel", () => {
  const FILES = [
    "components/chat-artifact-action.tsx",
    "components/question-card/question-card.tsx",
    "components/sidebar-recents.tsx",
    "components/chat-artifact-parametric-chart.tsx",
  ];
  for (const file of FILES) {
    it(`${file}: input, textarea, dan select berlabel`, () => {
      const source = read(file);
      const unnamed = ["input", "textarea", "select"]
        .flatMap((tag) => openingTags(source, tag))
        .filter((tag) => !/type=["'](hidden|checkbox|radio)["']/.test(tag))
        .filter((tag) => !/aria-label(ledby)?=/.test(tag));
      expect(unnamed.map((tag) => tag.replace(/\s+/g, " ").slice(0, 90))).toEqual([]);
    });
  }
});

describe("25c.2/KC-1: fokus tanpa cincin atau penanda pengganti (keputusan pemilik 2026-11-27, T7 pilihan B)", () => {
  it("CSS menghapus cincin :focus-visible aksen, --accent-glow, dan batas fokus checkbox; :focus/:focus-visible = outline none", () => {
    const css = read("styles.css");
    expect(css).not.toContain("--accent-glow");
    expect(css).not.toMatch(/\.composer-shell:has\(/);
    expect(css).not.toMatch(/outline:\s*2px solid var\(--accent\)/);
    expect(css).not.toMatch(/input:focus-visible\s*\+\s*\[data-checkbox-box\]/);
    expect(css).toMatch(/:focus,\s*:focus-visible\s*\{\s*outline:\s*none;/);
  });

  it("tidak ada kelas fokus ring/outline/shadow, ring-offset, atau focus-quiet di komponen", () => {
    const bad: string[] = [];
    for (const file of sourceFiles()) {
      const source = readFileSync(file, "utf8");
      for (const hit of source.match(/focus(?:-visible|-within)?:(?:ring|shadow)\S*|focus(?:-visible)?:outline\S*|ring-offset-\S*|focus-quiet/g) ?? []) bad.push(`${file.slice(SRC.length + 1)}: ${hit}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("14.5-a: layar penuh diagram", () => {
  it("memakai useModalPanelFocus (fokus awal, jebakan fokus, kembalikan fokus) dan tidak lagi punya pendengar Escape sendiri", () => {
    const source = read("components/chat-artifact-diagram.tsx");
    expect(source).toContain("useModalPanelFocus");
    expect(source).not.toMatch(/event\.key === "Escape"\) setFullscreen/);
  });
});

describe("14.5-a: id kolom cari tabel", () => {
  it("dua tabel di halaman memakai id pencarian berbeda", () => {
    const artifact = { title: "T", columns: ["A", "B"], rows: [["1", "2"], ["3", "4"]] } as never;
    const { container } = render(
      <>
        <ChatArtifactTable artifact={artifact} />
        <ChatArtifactTable artifact={artifact} />
      </>,
    );
    const ids = [...container.querySelectorAll("input[type='search'], input[id]")].map((input) => input.id).filter(Boolean);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
    expect(screen.getAllByRole("searchbox").length).toBeGreaterThanOrEqual(2);
  });
});
