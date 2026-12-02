// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatArtifactBlock, isInlineArtifact } from "@/components/chat-artifact-block";
import { ChatArtifactImage } from "@/components/chat-artifact-image";
import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { resetGoogleStatusForTests, setGoogleStatus } from "@/lib/files/google/status";
import { driveSink } from "@/lib/files/sinks/drive";
import { localSink } from "@/lib/files/sinks/local";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { renderWithApp } from "@/test/render";

beforeEach(() => {
  resetGoogleStatusForTests();
  vi.spyOn(driveSink, "preload").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");
const driveStatus = (drive: Record<string, unknown>) => ({ drive }) as unknown as GoogleSettingsStatus;

describe("blok media (10b-3, K5)", () => {
  it("gambar menjaga rasio dan tingginya dibatasi 320 px", async () => {
    renderWithApp(<ChatArtifactImage artifact={{ type: "image", url: "data:image/png;base64,AAAA", title: "Foto" }} />);
    const img = await screen.findByAltText("Foto");
    expect(img.className).toContain("max-h-80");
    expect(img.className).toContain("object-contain");
    expect(img.className.split(" ")).not.toContain("w-full");
    expect(img.getAttribute("loading")).toBe("lazy");
  });

  it("tanpa Drive, tombol Download mengunduh lokal lewat SaveMenu", async () => {
    const save = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    renderWithApp(<ChatArtifactImage artifact={{ type: "image", url: "data:image/png;base64,AAAA", title: "Foto" }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Download" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]?.[1]).toBe("Foto.png");
    expect((save.mock.calls[0]?.[0] as Blob).type).toBe("image/png");
    expect(screen.queryByText("Save to Google Drive")).toBeNull();
  });

  it("dengan Drive, tombol Download membuka SaveMenu dan mengunggah ke Drive", async () => {
    setGoogleStatus(driveStatus({ configured: true, connected: true, save_folder: { id: "f1", name: "Images" } }));
    const save = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: true, url: "https://example.test/img", folderName: "Images" });
    vi.spyOn(driveSink, "available").mockReturnValue(true);
    renderWithApp(<ChatArtifactImage artifact={{ type: "image", url: "data:image/png;base64,AAAA", title: "Foto" }} />);
    fireEvent.keyDown(await screen.findByRole("button", { name: "Download" }), { key: "Enter" });
    expect(await screen.findByText("Images")).toBeTruthy();
    fireEvent.click(screen.getByText("Save to Google Drive"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]?.[1]).toBe("Foto.png");
  });

  it("di chat: satu bingkai, Download di kepala kartu, tidak otomatis membuka panel (25b.5)", async () => {
    const artifact = { type: "image", url: "data:image/png;base64,AAAA", title: "Foto" };
    const onOpenPanel = vi.fn();
    const { container } = renderWithApp(
      <ChatArtifactBlock artifact={artifact} pending={false} onSend={() => undefined} onOpenPanel={onOpenPanel} onRespondToAction={async () => ({ ok: true })} />,
    );
    const download = await screen.findByRole("button", { name: "Download" });
    expect(container.querySelectorAll("[data-chat-block]")).toHaveLength(1);
    expect(container.querySelector("header")?.contains(download)).toBe(true);
    expect(download.getAttribute("data-variant")).toBe("secondary");
    fireEvent.click(screen.getByRole("button", { name: "Expand to panel" }));
    expect(onOpenPanel).toHaveBeenCalledWith(artifact);
    expect(isInlineArtifact(artifact)).toBe(true);
  });

  it("tanpa onExpand (panel pratinjau): tanpa bingkai dan tanpa kepala (25b.5)", async () => {
    const { container } = renderWithApp(<ChatArtifactImage artifact={{ type: "image", url: "data:image/png;base64,AAAA", title: "Foto" }} />);
    await screen.findByAltText("Foto");
    expect(container.querySelector("[data-chat-block], header")).toBeNull();
  });

  it("tidak ada label kapital/monospace pada blok media dan data", () => {
    for (const f of ["chat-artifact-image.tsx", "chat-artifact-audio.tsx", "chat-artifact-status.tsx", "chat-artifact-card.tsx", "chat-block.tsx"]) {
      expect(read(f), f).not.toMatch(/uppercase|tracking-wide|font-mono/);
    }
  });
});
