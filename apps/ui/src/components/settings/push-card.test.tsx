// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PushCard } from "@/components/settings/push-card";
import * as webPush from "@/lib/web-push";

vi.mock("@/lib/api", () => ({ isRemoteBrowser: () => true }));
vi.mock("@/lib/web-push", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/web-push")>();
  return { ...actual, readPushState: vi.fn(), enablePush: vi.fn(), disablePush: vi.fn() };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mocked = vi.mocked(webPush);

describe("PushCard", () => {
  it("off: turns notifications on", async () => {
    mocked.readPushState.mockResolvedValue("off");
    mocked.enablePush.mockResolvedValue("on");
    render(<PushCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    expect(await screen.findByRole("button", { name: "Turn off" })).toBeTruthy();
    expect(screen.getByText("On")).toBeTruthy();
  });

  it("on: turns notifications off", async () => {
    mocked.readPushState.mockResolvedValue("on");
    mocked.disablePush.mockResolvedValue(undefined);
    render(<PushCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(mocked.disablePush).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  it("blocked: explains and offers Check again", async () => {
    mocked.readPushState.mockResolvedValue("blocked");
    render(<PushCard />);
    expect(await screen.findByText("Blocked")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn on" })).toBeNull();
    mocked.readPushState.mockResolvedValue("off");
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  it("iPhone not installed: tells to add to Home Screen and has no button", async () => {
    mocked.readPushState.mockResolvedValue("install");
    render(<PushCard />);
    expect(await screen.findByText(/Add to Home Screen/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("permission denied while turning on moves to blocked", async () => {
    mocked.readPushState.mockResolvedValue("off");
    mocked.enablePush.mockResolvedValue("blocked");
    render(<PushCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    expect(await screen.findByText("Blocked")).toBeTruthy();
  });

  it("subscribe failure shows an alert and stays off", async () => {
    mocked.readPushState.mockResolvedValue("off");
    mocked.enablePush.mockRejectedValue(new webPush.PushError("Could not subscribe this device. Check the connection and try again."));
    render(<PushCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not subscribe");
    expect(screen.getByRole("button", { name: "Turn on" })).toBeTruthy();
  });
});
