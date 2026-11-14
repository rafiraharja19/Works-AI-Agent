// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesktopSection, updateText } from "@/components/settings/desktop-section";
import type { UpdateStatus } from "@/lib/api";

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: unknown }) => <a>{children as string}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function setup({ packaged = true, initial = { phase: "idle" } as UpdateStatus } = {}) {
  let push: (status: UpdateStatus) => void = () => {};
  const unsubscribe = vi.fn();
  const settings = { autostart: false, startInTray: true, keepRunningOnClose: true, notifications: true, allowRemoteImages: false };
  const bridge = {
    version: "1.9.8",
    platform: "win32",
    getSettings: vi.fn(async () => ({ settings, startup: "off", packaged, version: "1.9.8", platform: "win32" })),
    getUpdateStatus: vi.fn(async () => initial),
    onUpdateStatus: vi.fn((listener: (status: UpdateStatus) => void) => ((push = listener), unsubscribe)),
    checkUpdates: vi.fn(async () => "current"),
    installUpdate: vi.fn(async () => true),
  };
  (window as unknown as { works: unknown }).works = { desktop: bridge };
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DesktopSection />
    </QueryClientProvider>,
  );
  return { bridge, unsubscribe, view, push: (status: UpdateStatus) => act(() => push(status)) };
}

afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

describe("updateText", () => {
  it("uses the P8 wording for each phase", () => {
    expect(updateText({ phase: "checking" }, "1")).toBe("Checking…");
    expect(updateText({ phase: "downloading", version: "1.10.0", percent: 42, transferred: 5_242_880, total: 12_582_912 }, "1")).toBe("Downloading 1.10.0 · 42% · 5.0 of 12.0 MB");
    expect(updateText({ phase: "downloading", version: "1.10.0", percent: 0 }, "1")).toBe("Downloading 1.10.0 · 0%");
    expect(updateText({ phase: "ready" }, "1")).toBe("Ready to install");
    expect(updateText({ phase: "installing" }, "1")).toBe("Installing…");
    expect(updateText({ phase: "idle" }, "1")).toBe("Works 1");
    expect(updateText({ phase: "idle", upToDate: true }, "1")).toBe("Works 1 is up to date");
  });
});

describe("Updates row", () => {
  it("checks for updates, follows pushed status with a progress bar, and installs when ready", async () => {
    const { bridge, push } = setup();
    const button = await screen.findByRole("button", { name: "Check for updates" });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("progressbar")).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(bridge.checkUpdates).toHaveBeenCalledOnce());

    push({ phase: "checking" });
    expect(screen.getByText("Checking…")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Check for updates" }) as HTMLButtonElement).disabled).toBe(true);

    push({ phase: "downloading", version: "1.10.0", percent: 42, transferred: 5_242_880, total: 12_582_912 });
    expect(screen.getByText("Downloading 1.10.0 · 42% · 5.0 of 12.0 MB")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Update progress" }).getAttribute("aria-valuenow")).toBe("42");

    push({ phase: "ready", version: "1.10.0" });
    expect(screen.getByText("Ready to install")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Restart and install" }));
    await waitFor(() => expect(bridge.installUpdate).toHaveBeenCalledOnce());

    push({ phase: "installing", version: "1.10.0" });
    expect(screen.getByText("Installing…")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Restart and install" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the current status on open, unsubscribes on unmount, and disables the button in a development build", async () => {
    const { bridge, unsubscribe, view } = setup({ packaged: false, initial: { phase: "ready", version: "1.10.0" } });
    expect(await screen.findByText("Ready to install")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Restart and install" }) as HTMLButtonElement).disabled).toBe(true);
    expect(bridge.getUpdateStatus).toHaveBeenCalled();
    view.unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
