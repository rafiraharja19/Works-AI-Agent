// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AvatarPicker, INITIALS_AVATAR } from "@/components/bots/avatar-picker";
import { AVATAR_TEMPLATES, BotAvatar } from "@/components/bots/bot-avatar";
import { cropRect, sniffAvatar } from "@/lib/avatar-file";
import { botTeamsApi } from "@/lib/bot-teams-api";
import { renderWithApp, stubBackend } from "@/test/render";

const bytes = (text: string) => new Uint8Array([...text].map((char) => char.charCodeAt(0)));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("avatar file helpers", () => {
  it("sniffs by content and rejects SVG", () => {
    expect(sniffAvatar(bytes("<svg xmlns='x'/>"))).toBeNull();
    expect(sniffAvatar(bytes("GIF89a"))).toEqual({ moving: true, video: false });
    expect(sniffAvatar(bytes("\0\0\0\x18ftypisom"))).toEqual({ moving: true, video: true });
    expect(sniffAvatar(bytes("RIFF0000WEBPVP8X\x0a\0\0\0\x02"))).toEqual({ moving: true, video: false });
    expect(sniffAvatar(bytes("RIFF0000WEBPVP8 "))).toEqual({ moving: false, video: false });
  });

  it("keeps the crop square inside the image", () => {
    expect(cropRect(800, 400, 1, 0, 0)).toMatchObject({ sx: 0, sy: 0, side: 400 });
    expect(cropRect(800, 400, 2, 9999, 9999)).toMatchObject({ sx: 600, sy: 200, side: 200 });
  });
});

describe("AvatarPicker", () => {
  const open = (onSelect = vi.fn()) => {
    stubBackend({});
    renderWithApp(
      <AvatarPicker open onOpenChange={vi.fn()} botName="Narrator" value={INITIALS_AVATAR} onSelect={onSelect} />,
      "/chat",
    );
    return onSelect;
  };

  it("offers forty templates and returns the chosen preset", async () => {
    const onSelect = open();
    await screen.findByText("Choose photo · Narrator");
    expect(AVATAR_TEMPLATES).toHaveLength(40);
    const use = screen.getByRole("button", { name: "Use photo" }) as HTMLButtonElement;
    expect(use.disabled).toBe(true);
    fireEvent.click(document.querySelector('[data-avatar-template="bot-avatar-03-hex"]')!);
    fireEvent.click(use);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ avatar_kind: "preset", avatar_ref: "bot-avatar-03-hex" }));
  });

  it("marks the tile that replaces an old id as selected", async () => {
    stubBackend({});
    renderWithApp(
      <AvatarPicker open onOpenChange={vi.fn()} botName="Old" value={{ ...INITIALS_AVATAR, avatar_kind: "preset", avatar_ref: "bot-avatar-25-panda" }} onSelect={vi.fn()} />,
      "/chat",
    );
    await screen.findByText("Choose photo · Old");
    expect(document.querySelector('[data-avatar-template="bot-avatar-23-bear"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  it("plays only the hovered, focused, or selected tile", async () => {
    open();
    await screen.findByText("Choose photo · Narrator");
    const tile = (id: string) => document.querySelector(`[data-avatar-template="${id}"]`) as HTMLElement;
    const playing = () => [...document.querySelectorAll("[data-avatar-template]")].filter((node) => node.querySelectorAll("img").length > 1).map((node) => node.getAttribute("data-avatar-template"));
    // Dialog memfokuskan ubin pertama sendiri.
    fireEvent.blur(tile("bot-avatar-00-truffle"));
    expect(playing()).toEqual([]);
    fireEvent.pointerEnter(tile("bot-avatar-01-luna"));
    expect(playing()).toEqual(["bot-avatar-01-luna"]);
    fireEvent.pointerLeave(tile("bot-avatar-01-luna"));
    fireEvent.focus(tile("bot-avatar-02-zest"));
    expect(playing()).toEqual(["bot-avatar-02-zest"]);
    fireEvent.blur(tile("bot-avatar-02-zest"));
    fireEvent.click(tile("bot-avatar-03-hex"));
    expect(playing()).toEqual(["bot-avatar-03-hex"]);
  });

  it("shows a friendly error for an SVG file", async () => {
    open();
    await screen.findByText("Choose photo · Narrator");
    const input = document.querySelector("[data-file-pick-input]") as HTMLInputElement;
    const file = new File(["<svg/>"], "a.svg", { type: "image/svg+xml" });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("could not be read"));
  });

  it("falls back to initials for an unknown preset", async () => {
    renderWithApp(<BotAvatar avatar={{ ...INITIALS_AVATAR, avatar_kind: "preset", avatar_ref: "nope" }} fallback="NA" size="size-8" shape="rounded-full" />, "/chat");
    expect(await screen.findByText("NA")).toBeTruthy();
  });

  it("marks a transparent crop and drops the mark for a template or initials", async () => {
    let alpha = 0;
    vi.stubGlobal("createImageBitmap", async () => ({ width: 10, height: 10 }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      clearRect: () => undefined,
      drawImage: () => undefined,
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, alpha]) }),
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["x"], { type: "image/webp" })));
    const upload = vi
      .spyOn(botTeamsApi, "uploadAvatar")
      .mockResolvedValue({ ...INITIALS_AVATAR, avatar_kind: "image", avatar_ref: "a.webp", avatar_meta: { width: 512 } });
    for (const [value, expected] of [[0, { width: 512, cutout: true }], [255, { width: 512 }]] as const) {
      alpha = value;
      const onSelect = open();
      await screen.findByText("Choose photo · Narrator");
      const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "a.png", { type: "image/png" });
      fireEvent.change(document.querySelector("[data-file-pick-input]")!, { target: { files: [file] } });
      fireEvent.click(await screen.findByRole("button", { name: "Save" }));
      await waitFor(() => expect(onSelect).toHaveBeenCalled());
      expect(onSelect.mock.calls[0]![0].avatar_meta).toEqual(expected);
      cleanup();
    }
    upload.mockRestore();
    expect(INITIALS_AVATAR.avatar_meta).toEqual({});
  });
});
