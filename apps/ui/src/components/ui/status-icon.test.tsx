// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StatusIcon } from "./status-icon";

const css = readFileSync("src/styles.css", "utf8");

afterEach(cleanup);

describe("StatusIcon (36.0h)", () => {
  it.each([
    ["approval", "Needs your approval", "lucide-shield"],
    ["question", "Has a question for you", "lucide-circle-question-mark"],
    ["failed", "Failed", "lucide-triangle-alert"],
  ] as const)("%s: label, tooltip, dan bentuk ikon", (state, label, iconClass) => {
    render(<StatusIcon state={state} />);
    const el = screen.getByRole("img", { name: label });
    expect(el.getAttribute("title")).toBe(label);
    expect(el.getAttribute("data-status")).toBe(state);
    expect(el.querySelector("svg")?.getAttribute("class")).toContain(iconClass);
  });

  // Animasi transform pada <svg> tidak di-composite Chromium (main thread tiap frame); pembungkus <span> di-composite.
  it.each(["approval", "question", "failed"] as const)("%s: yang digerakkan pembungkus HTML, bukan <svg>", (state) => {
    render(<StatusIcon state={state} />);
    const glyph = screen.getByRole("img").firstElementChild;
    expect(glyph?.tagName).toBe("SPAN");
    expect(glyph?.className).toBe("status-icon__glyph");
    expect(glyph?.firstElementChild?.tagName).toBe("svg");
    expect(css).toMatch(new RegExp(`\\.status-icon--${state} \\.status-icon__glyph \\{\\s*animation: status-`));
    expect(css).not.toMatch(new RegExp(`\\.status-icon--${state} svg \\{\\s*animation`));
  });

  it("working: tiga garis tebal bergeser bergantian, hanya transform, warna teks sukses", () => {
    render(<StatusIcon state="working" />);
    const el = screen.getByRole("img", { name: "Working" });
    expect(el.querySelector("svg")).toBeNull();
    const bars = el.querySelector(".status-icon__bars");
    expect(bars?.getAttribute("aria-hidden")).toBe("true");
    expect(bars?.children).toHaveLength(3);
    expect(css).toMatch(/\.status-icon--working \{\s*color: var\(--status-success-text\);/);
    expect(css).toMatch(/\.status-icon__bars > span \{[^}]*left: 15%;\s*width: 70%;\s*height: 17%;/);
    expect(css).toContain("animation: status-slide var(--duration-status-working) var(--ease-linear) infinite;");
    expect(css).toContain("--duration-status-working: 900ms");
    expect(css).not.toMatch(/status-icon__ring|status-spin/);
  });

  it("working saat gerak dikurangi: diam, garis tengah ke kiri dan bawah ke kanan", () => {
    for (const root of ['\\[data-motion="reduced"\\]', ':not\\(\\[data-motion="full"\\]\\)']) {
      expect(css).toMatch(new RegExp(`:root${root} \\.status-icon__bars > span:nth-child\\(2\\) \\{\\s*transform: translateX\\(-21%\\);`));
      expect(css).toMatch(new RegExp(`:root${root} \\.status-icon__bars > span:nth-child\\(3\\) \\{\\s*transform: translateX\\(21%\\);`));
    }
  });

  it("working di lencana avatar memakai --status-success yang lebih cerah", () => {
    expect(css).toMatch(
      /\.status-icon--badge-team\.status-icon--working,\s*\.status-icon--badge-bot\.status-icon--working \{\s*color: var\(--status-success\);/,
    );
  });

  it("unread: titik tanpa svg", () => {
    render(<StatusIcon state="unread" />);
    expect(screen.getByRole("img", { name: "Unread" }).querySelector("svg")).toBeNull();
  });

  it("idle: tidak ada apa pun", () => {
    const { container } = render(<StatusIcon state="idle" />);
    expect(container.firstChild).toBeNull();
  });

  it("jumlah dan batas anggaran masuk ke label", () => {
    render(<StatusIcon state="approval" count={2} />);
    render(<StatusIcon state="failed" budget />);
    expect(screen.getByRole("img", { name: "2 need your approval" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Budget limit reached" })).toBeTruthy();
  });

  it("ukuran baris dan lencana, serta ikon diam", () => {
    render(<StatusIcon state="question" />);
    expect(screen.getByRole("img").className).toContain("status-icon--row");
    cleanup();
    render(<StatusIcon state="question" size="badge-team" still />);
    const el = screen.getByRole("img");
    expect(el.className).toContain("status-icon--badge-team");
    expect(el.className).toContain("status-icon--still");
  });

  it("38.2j: lencana avatar tanpa latar, kotak sebesar glyph, tanda dalam ikon tetap sewarna baris", () => {
    for (const rule of css.match(/^\.status-icon--badge-[^{]*\{[^}]*\}/gm) ?? []) expect(rule).not.toMatch(/background|radius/);
    for (const [badge, size] of [["team", "0.9375rem"], ["bot", "0.8125rem"]]) {
      expect(css).toMatch(new RegExp(`\\.status-icon--badge-${badge},\\s*\\.status-icon--badge-${badge} svg \\{\\s*width: ${size};\\s*height: ${size};`));
    }
    expect(css).toContain("stroke: var(--status-row);");
  });

  it("gerak: token durasi, hanya transform, diam saat gerak dikurangi", () => {
    expect(css).toContain("--duration-status-attention: 2400ms");
    for (const name of ["status-hop", "status-tilt", "status-shake", "status-beat", "status-slide"]) {
      const frames = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
      expect(frames).toContain("transform");
      expect(frames).not.toMatch(/opacity|box-shadow|width|height/);
    }
    expect(css).toMatch(/:root\[data-motion="reduced"\] \.status-icon \*/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*:root:not\(\[data-motion="full"\]\) \.status-icon \* \{\s*animation: none;/);
  });
});
