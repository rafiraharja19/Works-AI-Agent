// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import { renderWithApp } from "@/test/render";

afterEach(() => {
  cleanup();
});

describe("ActivityStreamHeader (14b.9b-2)", () => {
  it("menampilkan 'Working…' dengan penghitung m:ss dan tanpa tombol Cancel/Retry", async () => {
    renderWithApp(<ActivityStreamHeader startedAt={Date.now() - 8_000} />);
    expect(await screen.findByText("Working…")).toBeTruthy();
    expect(screen.getByText(/^0:0[89]$/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("server lambat > 15 dtk dan percobaan ulang provider dijelaskan jujur", async () => {
    renderWithApp(<ActivityStreamHeader startedAt={Date.now() - 20_000} />);
    expect(await screen.findByText(/responding slowly/)).toBeTruthy();
    cleanup();
    renderWithApp(<ActivityStreamHeader startedAt={Date.now()} stage="retrying" />);
    expect(await screen.findByText(/busy, retrying/)).toBeTruthy();
  });

  it("menunggu pengguna: 'Waiting for you' tanpa penghitung", async () => {
    renderWithApp(<ActivityStreamHeader startedAt={Date.now() - 5000} awaiting />);
    expect(await screen.findByText("Waiting for you")).toBeTruthy();
    expect(screen.queryByText(/^\d+:\d{2}$/)).toBeNull();
  });

  it("penghitung terus naik tiap detik", async () => {
    renderWithApp(<ActivityStreamHeader startedAt={Date.now()} />);
    await screen.findByText("0:00");
    await waitFor(() => expect(screen.getByText(/^0:0[1-9]$/)).toBeTruthy(), { timeout: 3000 });
  });

  it("sambung ulang: 'Reconnecting…' menggantikan label lain dan hilang saat pulih (14b.9a)", async () => {
    const view = renderWithApp(<ActivityStreamHeader startedAt={Date.now() - 20_000} stage="retrying" reconnecting />);
    expect(await screen.findByText("Reconnecting…")).toBeTruthy();
    expect(screen.queryByText(/busy, retrying|responding slowly/)).toBeNull();
    view.rerender(<ActivityStreamHeader startedAt={Date.now()} />);
    expect(await screen.findByText("Working…")).toBeTruthy();
    expect(screen.queryByText("Reconnecting…")).toBeNull();
  });
});
