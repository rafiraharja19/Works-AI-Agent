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

  it("explains a slow AI server after 15 seconds without finishing", async () => {
    renderWithApp(<ChatActivityStrip stages={["generating"]} streaming startedAt={Date.now() - 20000} onCancel={() => {}} />);
    expect((await screen.findAllByText(/responding slowly/)).length).toBeGreaterThan(0);
  });

  it("keeps the retry message instead of the slow one", async () => {
    renderWithApp(<ChatActivityStrip stages={["retrying"]} streaming startedAt={Date.now() - 20000} onCancel={() => {}} />);
    expect((await screen.findAllByText(/busy, retrying/)).length).toBeGreaterThan(0);
  });
});
