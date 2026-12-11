// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatBlock } from "@/components/chat-block";
import { Card } from "@/components/kit";

afterEach(cleanup);

const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

describe("Card", () => {
  it("renders a titled section with description and actions", () => {
    render(
      <Card title="Theme" description="Pick one" actions={<button type="button">Act</button>}>
        body
      </Card>,
    );
    expect(screen.getByRole("heading", { name: "Theme" })).toBeTruthy();
    expect(screen.getByText("Pick one")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Act" })).toBeTruthy();
    expect(screen.getByText("body")).toBeTruthy();
  });

  it("is the one card surface: 10px radius token, border, card background", () => {
    const { container } = render(<Card title="x">y</Card>);
    const card = container.firstElementChild as HTMLElement;
    expect(card.className).toContain("rounded-lg");
    expect(card.className).toContain("border-hairline");
    expect(card.className).toContain("bg-card");
    expect(card.className).not.toContain("rounded-xl");
  });

  it("works without a header when no title is given, and accepts className and another element", () => {
    const { container } = render(
      <Card as="div" className="max-w-3xl">
        content
      </Card>,
    );
    const card = container.firstElementChild as HTMLElement;
    expect(card.tagName).toBe("DIV");
    expect(card.className).toContain("max-w-3xl");
    expect(container.querySelector("header")).toBeNull();
    expect(screen.getByText("content")).toBeTruthy();
  });
});

describe("ChatBlock uses the shared Card", () => {
  it("renders title, type label and content inside one card", () => {
    const { container } = render(
      <ChatBlock type="chart" title="Sales" typeLabel="Chart">
        <p>plot</p>
      </ChatBlock>,
    );
    expect(screen.getByRole("heading", { name: "Sales" })).toBeTruthy();
    expect(screen.getByText("Chart")).toBeTruthy();
    expect(screen.getByText("plot")).toBeTruthy();
    // Satu bingkai (border Card); latar bg-card memisahkan kartu dari transkrip bg-background (B11, Fase 30.3).
    expect(container.querySelectorAll(".border-hairline").length).toBe(1);
    expect(container.querySelector("section")?.className).toContain("bg-card");
  });

  it("does not define its own card classes", () => {
    const source = read("chat-block.tsx");
    expect(source).toContain('from "@/components/kit"');
    expect(source).toContain("<Card as=\"section\"");
    expect(source).not.toMatch(/<section[^>]*bg-card/);
  });
});

describe("no double frame inside artifacts", () => {
  const INNER = [
    "chat-artifact-chart.tsx",
    "chat-artifact-table.tsx",
    "chat-artifact-quiz.tsx",
    "chat-artifact-options-card.tsx",
    "chat-artifact-parametric-chart.tsx",
    "chat-artifact-recommendation-carousel.tsx",
    "chat-artifact-document.tsx",
    "chat-artifact-webapp.tsx",
  ];
  for (const file of INNER) {
    // Kontrol kecil (input cari, pil, menu popover) boleh punya garis + latar; yang dilarang adalah wadah berpadding (kartu dalam kartu).
    it(`${file} has no padded border + card container of its own`, () => {
      expect(read(file)).not.toMatch(/border border-border bg-card(\/\d+)?( p-[2-6]|")/);
    });
  }
});
