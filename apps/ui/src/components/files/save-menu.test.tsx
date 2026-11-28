// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiJson = vi.hoisted(() => vi.fn());
const openPicker = vi.hoisted(() => vi.fn());
const notifyAction = vi.hoisted(() => vi.fn());
const notifyError = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiJson, isRemoteBrowser: () => false };
});
vi.mock("@/lib/files/google/picker", () => ({ openPicker }));
vi.mock("@/lib/notify", () => ({ notify: { action: notifyAction, error: notifyError } }));

import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { resetGoogleStatusForTests, setGoogleStatus } from "@/lib/files/google/status";
import { driveSink } from "@/lib/files/sinks/drive";
import { localSink } from "@/lib/files/sinks/local";
import { SaveMenu } from "./save-menu";

const status = (drive: Record<string, unknown>) => ({ drive }) as unknown as GoogleSettingsStatus;
const getBlob = () => Promise.resolve(new Blob(["x"]));
const ui = () => (
  <SaveMenu getBlob={getBlob} name="a.md">
    {() => <button type="button">Save</button>}
  </SaveMenu>
);

const openMenu = () => fireEvent.keyDown(screen.getByText("Save"), { key: "Enter" });

beforeEach(() => {
  resetGoogleStatusForTests();
  vi.spyOn(driveSink, "preload").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("SaveMenu", () => {
  it("without Drive the button downloads directly", async () => {
    const save = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    render(ui());
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toBe("a.md");
    expect(screen.queryByText("Save to Google Drive")).toBeNull();
  });

  it("with Drive opens a menu showing the folder; Save to Drive toasts with Open", async () => {
    setGoogleStatus(status({ configured: true, connected: true, save_folder: { id: "f", name: "Reports" } }));
    const save = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: true, url: "https://example.test/f", folderName: "Reports" });
    vi.spyOn(driveSink, "available").mockReturnValue(true);
    render(ui());
    openMenu();
    expect(await screen.findByText("Download")).toBeTruthy();
    expect(screen.getByText("Reports")).toBeTruthy();
    fireEvent.click(screen.getByText("Save to Google Drive"));
    await waitFor(() => expect(notifyAction).toHaveBeenCalled());
    expect(save).toHaveBeenCalled();
    expect(notifyAction.mock.calls[0]?.[0]).toBe("Saved to Google Drive › Reports: a.md");
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    notifyAction.mock.calls[0]?.[1].onClick();
    expect(open).toHaveBeenCalledWith("https://example.test/f", "_blank", "noopener,noreferrer");
  });

  it("failure toasts an error whose Retry saves again", async () => {
    setGoogleStatus(status({ configured: true, connected: true, save_folder: null }));
    const save = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: false, code: "unavailable" });
    vi.spyOn(driveSink, "available").mockReturnValue(true);
    render(ui());
    openMenu();
    fireEvent.click(await screen.findByText("Save to Google Drive"));
    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    notifyError.mock.calls[0]?.[1].retry();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  });

  it("Change destination folder picks, persists and refreshes status", async () => {
    setGoogleStatus(status({ configured: true, connected: true, save_folder: null }));
    openPicker.mockResolvedValue([{ id: "f2", name: "New" }]);
    apiJson.mockResolvedValue(status({ configured: true, connected: true, save_folder: { id: "f2", name: "New" } }));
    render(ui());
    openMenu();
    fireEvent.click(await screen.findByText("Change destination folder…"));
    await waitFor(() =>
      expect(apiJson).toHaveBeenCalledWith("/api/google/drive/folder", { method: "PUT", json: { id: "f2", name: "New" } }),
    );
    expect(openPicker).toHaveBeenCalledWith({ mode: "folder", multiple: false });
  });
});
