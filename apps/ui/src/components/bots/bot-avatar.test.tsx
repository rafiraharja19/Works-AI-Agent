// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INITIALS_AVATAR } from "@/components/bots/avatar-picker";
import { AVATAR_TEMPLATES, BotAvatar, findTemplate, type AvatarFields } from "@/components/bots/bot-avatar";
import { TeamAvatar } from "@/components/bots/team-list";
import { Initials } from "@/components/bots/team-draft-review";
import { EntityAvatar } from "@/components/settings/team-controls";
import { setAppearance } from "@/lib/appearance";
import { apiFetch } from "@/lib/api";
import manifest from "@/assets/bot-avatars/manifest.json";

vi.mock("@/lib/api", async (load) => ({
  ...(await load<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(async () => new Response("x")),
}));

const src = join(__dirname, "..", "..");
const colors = { colorFrom: "#112233", colorTo: "#445566" };
const preset: AvatarFields = { ...INITIALS_AVATAR, avatar_kind: "preset", avatar_ref: "bot-avatar-11-star" };
const stored = (over: Partial<AvatarFields>): AvatarFields => ({
  ...INITIALS_AVATAR,
  avatar_kind: "image",
  avatar_ref: `${Math.random().toString(16).slice(2)}.webp`,
  avatar_mime: "image/webp",
  ...over,
});
const show = (avatar: AvatarFields) =>
  render(<BotAvatar avatar={avatar} fallback="NA" size="size-8" shape="rounded-full" {...colors} />).container
    .firstElementChild as HTMLElement;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const expectBare = (container: HTMLElement) => {
  expect(container.querySelector("img")).toBeTruthy();
  expect(container.innerHTML).not.toContain("rounded-full");
  expect(container.innerHTML).not.toContain("gradient");
  expect(container.textContent).toBe("");
};

describe("BotAvatar frame rules", () => {
  it("shows a template without frame in the shared avatars", () => {
    const entity = { ...preset, color_from: colors.colorFrom, color_to: colors.colorTo };
    for (const node of [
      <TeamAvatar name="Video" avatar={preset} {...colors} />,
      <EntityAvatar entity={entity} name="Video" />,
      <Initials name="Video" avatarRef="bot-avatar-11-star" {...colors} />,
    ]) {
      expectBare(render(node).container);
      cleanup();
    }
  });

  it("is the only frame used by the other three places", () => {
    for (const file of ["bot-first-screen", "create-bot-modal", "cross-team-activity-popover"]) {
      expect(readFileSync(join(src, "components", "bots", `${file}.tsx`), "utf8")).toMatch(/<BotAvatar\s/);
    }
  });

  it("returns to initials with a frame for an unknown id or a failed image", () => {
    expect(show({ ...preset, avatar_ref: "nope" }).textContent).toBe("NA");
    const node = show(preset);
    for (let i = 0; i < 2; i += 1) fireEvent.error(node.querySelector("img")!);
    expect(node.textContent).toBe("NA");
    expect(node.getAttribute("style")).toContain("background");
  });

  it("keeps the shape of a transparent upload", async () => {
    const node = show(stored({ avatar_meta: { cutout: true } }));
    expect(node.textContent).toBe("NA"); // loading
    await waitFor(() => expect(node.querySelector("img")).toBeTruthy());
    expect(node.innerHTML).not.toContain("rounded-full");
    expect(node.style.background).toBe("");
  });

  it("clips a plain photo and a video to a circle without gradient", async () => {
    const photo = show(stored({}));
    await waitFor(() => expect(photo.querySelector("img.rounded-full")).toBeTruthy());
    expect(photo.style.background).toBe("");
    const video = show(stored({ avatar_kind: "animation", avatar_poster_ref: "p.webp", avatar_mime: "video/mp4" }));
    await waitFor(() => expect(video.querySelector("video.rounded-full")).toBeTruthy());
    expect(video.style.background).toBe("");
  });

  it("ships every manifest file with transparency", () => {
    expect(AVATAR_TEMPLATES).toHaveLength(40);
    for (const item of manifest) {
      for (const file of [item.small, item.large, item.still]) {
        const data = readFileSync(join(src, "assets", "bot-avatars", file));
        const chunk = data.toString("ascii", 12, 16);
        const alpha = chunk === "VP8X" ? data[20]! & 0x10 : chunk === "VP8L" ? data[24]! & 0x10 : 0;
        expect(alpha, file).toBeTruthy();
        expect(chunk === "VP8X" && Boolean(data[20]! & 0x02), file).toBe(file !== item.still);
      }
    }
  });

  it("maps every one of the thirty old ids", () => {
    const old = "01-mochi 02-blue 03-cloud 04-bunny 05-bear 06-clover 07-jelly 08-sprout 09-drop 10-cat 11-star 12-moon 13-shroom 14-ghost 15-cactus 16-penguin 17-fox 18-frog 19-owl 20-octo 21-robo 22-ember 23-planet 24-sun 25-panda 26-chick 27-whale 28-berry 29-bee 30-turtle".split(" ");
    expect(old).toHaveLength(30);
    for (const id of old) expect(findTemplate(`bot-avatar-${id}`), id).toBeTruthy();
    expect(findTemplate("bot-avatar-25-panda")!.label).toBe("Bear");
    expect(findTemplate("bot-avatar-02-blue")!.label).toBe("Hex");
  });
});

describe("moving templates (35.6h)", () => {
  const [anim] = [findTemplate("bot-avatar-11-star")!];
  const shown = (node: HTMLElement) => [...node.querySelectorAll("img:not(.hidden)")].map((img) => img.getAttribute("src"));
  const moving = (node: HTMLElement) => node.querySelector(`img[src="${anim.small}"]`) as HTMLImageElement | null;

  it("shows the still image while loading, then the animation", () => {
    const node = show(preset);
    expect(shown(node)).toEqual([anim.still]);
    fireEvent.load(moving(node)!);
    expect(shown(node)).toEqual([anim.small]);
  });

  it("falls back to the still image, then initials", () => {
    const node = show(preset);
    fireEvent.error(moving(node)!);
    expect(shown(node)).toEqual([anim.still]);
    fireEvent.error(node.querySelector("img")!);
    expect(node.textContent).toBe("NA");
  });

  it("stops for Reduce motion and switches as soon as the setting changes", () => {
    const node = show(preset);
    act(() => void setAppearance({ motion: "reduced" }));
    expect(moving(node)).toBeNull();
    expect(shown(node)).toEqual([anim.still]);
    act(() => void setAppearance({ motion: "system" }));
    expect(moving(node)).toBeTruthy();
  });

  it("stops while the window is hidden", () => {
    const node = show(preset);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(moving(node)).toBeNull();
    hidden.mockRestore();
    fireEvent(document, new Event("visibilitychange"));
    expect(moving(node)).toBeTruthy();
  });
});

describe("uploaded animation in the side panel (35.6h)", () => {
  it("shows the poster until it has to move, without falling back to initials", async () => {
    const upload = stored({ avatar_kind: "animation", avatar_ref: "rest.gif", avatar_poster_ref: "rest-poster.webp", avatar_mime: "image/gif" });
    const bot = (play: boolean) => <BotAvatar avatar={upload} fallback="NA" size="size-6" shape="rounded-full" play={play} />;
    const { container, rerender } = render(bot(false));
    await waitFor(() => expect(container.querySelector("img")).toBeTruthy());
    expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).not.toContain("/api/bot-avatars/rest.gif");
    const poster = container.querySelector("img")!.src;
    rerender(bot(true));
    expect(container.textContent).toBe("");
    await waitFor(() => expect(container.querySelector("img")!.src).not.toBe(poster));
    rerender(bot(false));
    expect(container.querySelector("img")!.src).toBe(poster);
  });
});
