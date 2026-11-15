// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatStreamStatus } from "@/components/chat-stream-status";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

function card(errorCode?: string, errorMessage?: string, onRetry = () => {}) {
  renderWithApp(<ChatStreamStatus status="failed" errorCode={errorCode} errorMessage={errorMessage} canRetry onRetry={onRetry} />);
}

describe("ChatStreamStatus: kotak galat memakai describeError (L6.3)", () => {
  it("timeout: judul 'Took longer than 15 min' + Retry berfungsi", async () => {
    const onRetry = vi.fn();
    card("timeout", undefined, onRetry);
    await screen.findByText("Took longer than 15 min");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("galat berkode: judul dan saran dari describeError", async () => {
    card("rate_limited", "Sorry, quota reached.");
    await screen.findByText("Rate limit reached");
    expect(screen.getByText("Wait a moment, then try again.")).toBeTruthy();
    expect(screen.queryByText("Could not produce an answer")).toBeNull();
  });

  it("kode tak dikenal atau tanpa kode: judul generik + pesan asli", async () => {
    card("kode_aneh_baru", "Pesan server");
    await screen.findByText("Could not produce an answer");
    expect(screen.getByText("Pesan server")).toBeTruthy();
  });
});
