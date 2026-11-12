// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatBrowserBanner } from "@/components/chat-browser-banner";
import { BrowserActivityCard } from "@/components/inspector/browser-activity-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(cleanup);

const active = { enabled: true, session: { active: true, origin: "supplier.example.com", tabs: 2, actions: 2 }, actions: [] };
const trail = {
  enabled: true,
  session: { active: false, origin: "", tabs: null, actions: 2 },
  actions: [
    { time: "2026-11-11T07:02:11+00:00", origin: "supplier.example.com", action: "Opened page" },
    { time: "2026-11-11T07:02:14+00:00", origin: "supplier.example.com", action: "Clicked “Orders”" },
  ],
};

describe("banner browser dikendalikan (14b 10.4)", () => {
  it("tampil dengan origin + tab, Stop memanggil API lalu menghentikan giliran", async () => {
    const calls = stubBackend({ "GET /api/browser/activity": active, "POST /api/browser/stop": { session: { ...active.session, active: false } } });
    const onStopped = vi.fn();
    renderWithApp(<ChatBrowserBanner conversationId="c1" pending={false} onStopped={onStopped} />);
    expect(await screen.findByText("Browser is being controlled by Works")).toBeTruthy();
    expect(screen.getByText("supplier.example.com · 2 tabs open")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(onStopped).toHaveBeenCalled());
    expect(calls.some((c) => c.key === "POST /api/browser/stop")).toBe(true);
  });

  it("tidak tampil bila sesi tidak aktif", async () => {
    stubBackend({ "GET /api/browser/activity": trail });
    renderWithApp(<ChatBrowserBanner conversationId="c1" pending={false} onStopped={() => {}} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("kartu Browser activity", () => {
  it("memuat baris waktu/origin/aksi dan catatan tanpa isi form", async () => {
    stubBackend({ "GET /api/browser/activity": trail });
    renderWithApp(<BrowserActivityCard conversationId="c1" pending={false} />);
    expect(await screen.findByText("Clicked “Orders”")).toBeTruthy();
    expect(screen.getByText("Form values are never recorded.")).toBeTruthy();
    expect(screen.getByText("2 actions")).toBeTruthy();
  });

  it("keadaan kosong bila browser menyala tanpa aksi; tersembunyi bila mati", async () => {
    stubBackend({ "GET /api/browser/activity": { enabled: true, session: { active: false, origin: "", tabs: null, actions: 0 }, actions: [] } });
    const { unmount } = renderWithApp(<BrowserActivityCard conversationId="c1" pending={false} />);
    expect(await screen.findByText("No browser actions yet")).toBeTruthy();
    unmount();
    stubBackend({ "GET /api/browser/activity": { enabled: false, session: { active: false, origin: "", tabs: null, actions: 0 }, actions: [] } });
    renderWithApp(<BrowserActivityCard conversationId="c1" pending={false} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Browser activity")).toBeNull();
  });
});
