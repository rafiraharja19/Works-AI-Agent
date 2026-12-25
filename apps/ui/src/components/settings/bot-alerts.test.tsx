// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotAlerts } from "@/components/settings/bot-alerts";
import { botTeamsApi, type BotRecord } from "@/lib/bot-teams-api";

const show = (prefs: BotRecord["notify_prefs"] = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BotAlerts bot={{ id: "b1", name: "Scout", notify_prefs: prefs } as BotRecord} quietHours={{ enabled: true, start: "22:00", end: "07:00" }} />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("BotAlerts", () => {
  it("bawaan: tidak dibisukan, ketiga jenis menyala, jam tenang Team disebut", () => {
    show();
    const [mute, ...kinds] = screen.getAllByRole("switch");
    expect(mute.getAttribute("aria-checked")).toBe("false");
    expect(kinds.map((item) => item.getAttribute("aria-checked"))).toEqual(["true", "true", "true"]);
    expect(screen.getByText("Team mute and quiet hours (22:00–07:00) still apply.")).toBeTruthy();
  });

  it("dibisukan: ketiga sakelar terkunci", () => {
    show({ muted: true });
    const [, ...kinds] = screen.getAllByRole("switch");
    expect(kinds.every((item) => item.hasAttribute("disabled"))).toBe(true);
    expect(screen.getByText("Muted: no alerts, even when Scout needs your permission.")).toBeTruthy();
  });

  it("gagal simpan menampilkan galat, Save again mengirim ulang nilai yang sama", async () => {
    const update = vi.spyOn(botTeamsApi, "updateBot").mockRejectedValueOnce(new Error("x")).mockResolvedValue({});
    show({ done: false });
    fireEvent.click(screen.getByRole("switch", { name: /Task failed/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Save again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(update.mock.calls).toEqual([
      ["b1", { notify_prefs: { done: false, failed: false } }],
      ["b1", { notify_prefs: { done: false, failed: false } }],
    ]);
  });
});
