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

  it("working: cincin Orca hijau, berputar 12 langkah per detik, penuh dan diam saat gerak dikurangi", () => {
    render(<StatusIcon state="working" />);
    const el = screen.getByRole("img", { name: "Working" });
    expect(el.querySelector("svg")).toBeNull();
    expect(el.querySelector(".status-icon__ring")?.getAttribute("aria-hidden")).toBe("true");
    expect(css).toMatch(/\.status-icon--working \{\s*color: var\(--status-success-text\);/);
    expect(css).toContain("animation: status-spin var(--duration-status-spin) steps(12, end) infinite;");
    expect(css).toContain("color-mix(in srgb, currentColor 25%, transparent)");
    expect(css.match(/\.status-icon__ring \{\s*border-color: currentColor;/g)).toHaveLength(2);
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
    for (const name of ["status-hop", "status-tilt", "status-shake", "status-beat"]) {
      const frames = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
      expect(frames).toContain("transform");
      expect(frames).not.toMatch(/opacity|box-shadow|width|height/);
    }
    expect(css).toMatch(/:root\[data-motion="reduced"\] \.status-icon \*/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*:root:not\(\[data-motion="full"\]\) \.status-icon \* \{\s*animation: none;/);
  });
});
