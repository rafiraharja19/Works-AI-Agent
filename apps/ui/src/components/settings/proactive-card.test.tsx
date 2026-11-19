// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProactiveCard } from "@/components/settings/proactive-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const STATUS = { enabled: false, interval_minutes: 60, start_hour: 8, end_hour: 21, last_check: null, last_result: null };

describe("Proactive check card", () => {
  it("is off by default and says it has not checked yet", async () => {
    stubBackend({ "GET /api/proactive": STATUS });
    renderWithApp(<ProactiveCard />);
    const box = (await screen.findByRole("switch", { name: "Check in the background" }));
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("It has not checked yet.")).toBeTruthy();
    expect(screen.queryByLabelText(/Check every/)).toBeNull(); // form tertutup bawaan (S-15)
    fireEvent.click(screen.getByRole("button", { name: "Customize" }));
    expect((screen.getByLabelText(/Check every/) as HTMLInputElement).value).toBe("60");
  });

  it("shows the schedule from the saved interval and hours", async () => {
    stubBackend({ "GET /api/proactive": { ...STATUS, interval_minutes: 30, start_hour: 8, end_hour: 22 } });
    renderWithApp(<ProactiveCard />);
    expect(await screen.findByText("every 30 min · 08:00–22:00")).toBeTruthy();
  });

  it("turns the check on", async () => {
    const calls = stubBackend({ "GET /api/proactive": STATUS, "PUT /api/proactive/settings": { ...STATUS, enabled: true } });
    renderWithApp(<ProactiveCard />);
    fireEvent.click(await screen.findByRole("switch", { name: "Check in the background" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/proactive/settings")?.body).toEqual({ enabled: true }));
  });

  it("saves new hours only when they changed and are valid", async () => {
    const calls = stubBackend({ "GET /api/proactive": STATUS, "PUT /api/proactive/settings": STATUS });
    renderWithApp(<ProactiveCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Customize" }));
    const save = (await screen.findByRole("button", { name: "Save" })) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/From hour/), { target: { value: "22" } });
    expect(save.disabled).toBe(true); // mulai >= akhir
    fireEvent.change(screen.getByLabelText(/From hour/), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText(/Check every/), { target: { value: "5" } });
    expect(save.disabled).toBe(true); // interval di bawah 15
    fireEvent.change(screen.getByLabelText(/Check every/), { target: { value: "30" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/proactive/settings")?.body).toEqual({ interval_minutes: 30, start_hour: 9, end_hour: 21 }));
  });

  it("checks now and shows the last result in plain words", async () => {
    const calls = stubBackend({
      "GET /api/proactive": { ...STATUS, last_check: "2026-10-25T10:00:00+00:00", last_result: "nothing_to_report" },
      "POST /api/proactive/run": { result: "notified", notified: true },
    });
    renderWithApp(<ProactiveCard />);
    expect(await screen.findByText(/found nothing to report/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check now" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/proactive/run")).toBe(true));
  });
});
