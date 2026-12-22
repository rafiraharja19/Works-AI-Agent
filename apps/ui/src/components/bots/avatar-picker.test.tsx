// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AvatarPicker, INITIALS_AVATAR } from "@/components/bots/avatar-picker";
import { AVATAR_TEMPLATES, BotAvatarContent } from "@/components/bots/bot-avatar";
import { cropRect, sniffAvatar } from "@/lib/avatar-file";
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

  it("offers ten templates and returns the chosen preset", async () => {
    const onSelect = open();
    await screen.findByText("Choose photo · Narrator");
    expect(AVATAR_TEMPLATES).toHaveLength(10);
    const use = screen.getByRole("button", { name: "Use photo" }) as HTMLButtonElement;
    expect(use.disabled).toBe(true);
    fireEvent.click(document.querySelector('[data-avatar-template="bot-avatar-02-blue"]')!);
    fireEvent.click(use);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ avatar_kind: "preset", avatar_ref: "bot-avatar-02-blue" }));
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
    renderWithApp(<BotAvatarContent avatar={{ ...INITIALS_AVATAR, avatar_kind: "preset", avatar_ref: "nope" }} fallback="NA" />, "/chat");
    expect(await screen.findByText("NA")).toBeTruthy();
  });
});
