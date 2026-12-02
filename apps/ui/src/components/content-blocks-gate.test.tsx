// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactCard } from "@/components/chat-artifact-card";
import { ChatArtifactOptionsCard } from "@/components/chat-artifact-options-card";
import { ChatArtifactTable } from "@/components/chat-artifact-table";
import { ChatMarkdown } from "@/components/chat-markdown";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);
const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

describe("blok konten R5 (N14b-62..66)", () => {
  it("N14b-62: gambar chat ukuran asli, tanpa potong, klik membuka lightbox", async () => {
    renderWithApp(<ChatArtifactCard artifact={{ type: "image", url: "data:image/png;base64,AAAA", title: "Foto" }} onOpen={() => undefined} />);
    const img = await screen.findByAltText("Foto");
    expect(img.className).not.toContain("object-cover");
    expect(img.className.split(" ")).not.toContain("w-full");
    expect(img.className).toContain("max-w-full");
    expect(read("chat-artifact-card.tsx")).not.toContain("aspect-[16/10]");
    fireEvent.click(img);
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  });

  it("N14b-65: tabel kosong 'No rows', pencarian tetap 'No rows match.'", async () => {
    renderWithApp(<ChatArtifactTable artifact={{ type: "table", title: "T", columns: ["a"], rows: [] }} />);
    expect(await screen.findByText("No rows")).toBeTruthy();
    expect(screen.queryByText("No rows match.")).toBeNull();
    cleanup();
    renderWithApp(<ChatArtifactTable artifact={{ type: "table", title: "T", columns: ["a"], rows: [["x"], ["y"]] }} />);
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.getByText("No rows match.")).toBeTruthy();
  });

  it("N14b-66: tabel markdown bergaya terang, bukan --code-bg", () => {
    const { container } = render(<ChatMarkdown text={"| a | b |\n|---|---|\n| 1 | 2 |"} />);
    const th = container.querySelector("th");
    expect(th?.className).toContain("bg-surface-2/50");
    expect(container.querySelector("table")?.parentElement?.className).toContain("border-hairline");
    // N14b-63: sr-only (absolute) di header harus terkurung pembungkus gulir, bukan bocor ke [data-page-scroll].
    expect(container.querySelector("table")?.parentElement?.className).toContain("relative");
    expect(container.innerHTML).not.toContain("--code-bg");
    expect(container.innerHTML).not.toContain("--code-fg");
  });

  it("N14b-64: options-card panjang terlipat dengan Show more", async () => {
    const bullets = ["a", "b", "c", "d", "e", "f"];
    const options = [
      { title: "A", description: "d", bullets },
      { title: "B", description: "d", bullets },
    ];
    const { container } = renderWithApp(<ChatArtifactOptionsCard artifact={{ type: "options-card", options }} />);
    await screen.findByText("Show more");
    const grid = container.querySelector("[data-options-grid]") as HTMLElement;
    expect(screen.getAllByRole("checkbox")).toHaveLength(8);
    fireEvent.click(screen.getByText("Show more"));
    expect(screen.getAllByRole("checkbox")).toHaveLength(12);
    expect(grid.className).toContain("overflow-y-auto");
    expect(screen.getByText("Show less")).toBeTruthy();
  });

  it("25b.3: poin options-card kosong saat dibuat, bisa dicentang dan dilepas, tetap saat dilipat", async () => {
    const options = [
      { title: "A", description: "d", bullets: ["satu", "b", "c", "d", "kelima"] },
      { title: "B", description: "d", bullets: ["dua"] },
    ];
    renderWithApp(<ChatArtifactOptionsCard artifact={{ type: "options-card", options }} />);
    const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
    await screen.findByText("satu");
    expect(screen.getAllByRole<HTMLInputElement>("checkbox").some((input) => input.checked)).toBe(false);
    fireEvent.click(box("satu"));
    expect(box("satu").checked).toBe(true);
    expect(box("dua").checked).toBe(false);
    expect(screen.getByText("satu").className).toContain("line-through");
    fireEvent.click(screen.getByText("Show more"));
    fireEvent.click(box("kelima"));
    fireEvent.click(screen.getByText("Show less"));
    fireEvent.click(screen.getByText("Show more"));
    expect(box("kelima").checked).toBe(true);
    fireEvent.click(box("satu"));
    expect(box("satu").checked).toBe(false);
    expect(screen.getByText("satu").className).not.toContain("line-through");
  });
});
