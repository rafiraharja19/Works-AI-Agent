// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const proposals = vi.fn();
vi.mock("@/lib/settings-api", () => ({ learningApi: { proposals: () => proposals(), approve: vi.fn(), reject: vi.fn() } }));

import { MemorySuggestions } from "./memory-suggestions";

const show = (payload: object) => {
  proposals.mockResolvedValue([{ id: 1, kind: "memory", trigger_kind: "tool", status: "pending", payload }]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemorySuggestions focus={false} />
    </QueryClientProvider>,
  );
};

afterEach(cleanup);

describe("MemorySuggestions", () => {
  it("shows the whole memory a suggestion would replace, and until when", async () => {
    const old = `I hold the team meeting every Tuesday. ${"Long detail. ".repeat(40)}end`;
    show({ content: "I hold the team meeting every Thursday.", replaces_text: old, expires_at: "2099-03-05T12:00:00.000000+00:00" });
    const line = await screen.findByText(`Replaces: ${old}`);
    expect(line.className).not.toMatch(/truncate|line-clamp/);
    expect(screen.getByText("Until Mar 5, 2099")).toBeTruthy();
  });

  it("adds no lines to a plain suggestion", async () => {
    show({ content: "I use Windows." });
    await screen.findByText("I use Windows.");
    expect(screen.queryByText(/^Replaces:|^Until /)).toBeNull();
  });
});
