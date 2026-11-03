// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatActivityStrip } from "@/components/chat-activity-strip";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

describe("ChatActivityStrip", () => {
  it("shows the stage while the answer is fresh", async () => {
    renderWithApp(<ChatActivityStrip stages={["generating"]} streaming startedAt={Date.now() - 2000} onCancel={() => {}} />);
    expect((await screen.findAllByText("Composing answer")).length).toBeGreaterThan(0);
  });

  it("names the Auto-mode stage when an action ran without a card", async () => {
    renderWithApp(<ChatActivityStrip stages={["generating", "auto_run"]} streaming startedAt={Date.now() - 2000} onCancel={() => {}} />);
    expect((await screen.findAllByText("Ran automatically (Auto mode)")).length).toBeGreaterThan(0);
  });

  it("explains a slow AI server after 15 seconds without finishing", async () => {
    renderWithApp(<ChatActivityStrip stages={["generating"]} streaming startedAt={Date.now() - 20000} onCancel={() => {}} />);
    expect((await screen.findAllByText(/responding slowly/)).length).toBeGreaterThan(0);
  });

  it("keeps the retry message instead of the slow one", async () => {
    renderWithApp(<ChatActivityStrip stages={["retrying"]} streaming startedAt={Date.now() - 20000} onCancel={() => {}} />);
    expect((await screen.findAllByText(/busy, retrying/)).length).toBeGreaterThan(0);
  });

  it("announces diagram drawing while active and completion only when the answer is final", async () => {
    const { unmount } = renderWithApp(<ChatActivityStrip stages={["generating", "drawing_diagram"]} streaming startedAt={Date.now() - 2000} onCancel={() => {}} />);
    expect((await screen.findAllByText(/diagram/i)).length).toBeGreaterThan(0);
    unmount();
    renderWithApp(<ChatActivityStrip stages={["generating", "drawing_diagram"]} streaming={false} status="final" durationMs={4000} startedAt={Date.now() - 4000} onCancel={() => {}} />);
    expect((await screen.findAllByText(/Done/)).length).toBeGreaterThan(0);
  });

  it("renders nothing for a failed answer", () => {
    const { container } = renderWithApp(<ChatActivityStrip stages={["generating"]} streaming={false} status="failed" startedAt={Date.now()} onCancel={() => {}} />);
    expect(container.querySelector("[aria-live]")).toBeNull();
  });
});

describe("ChatActivityStrip tanpa onCancel (side chat)", () => {
  it("tidak menampilkan tombol Cancel bila onCancel tidak diberikan", async () => {
    renderWithApp(<ChatActivityStrip stages={["generating"]} streaming startedAt={Date.now() - 2000} />);
    await screen.findAllByText("Composing answer");
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  it("tetap menampilkannya di main chat", async () => {
    renderWithApp(<ChatActivityStrip stages={["generating"]} streaming startedAt={Date.now() - 2000} onCancel={() => {}} />);
    expect(await screen.findByRole("button", { name: "Cancel" })).toBeTruthy();
  });
});
