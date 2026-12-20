import { describe, expect, it } from "vitest";
import { dataUrlToFile, drawAttachment, escapeWebText, findTargetSideChat, grabAttachment, queueWebAttachment, takeWebAttachments, webOriginFor, wrapWebText } from "./web-attachment";

const payload = { selector: "div.card", width: 10, height: 20, html: "<p>hi</p>", truncated: false, url: "https://a.test/", screenshot: null };

describe("web-attachment (34.9)", () => {
  it("escape: tag penutup di isi tidak bisa menutup blok", () => {
    const wrapped = wrapWebText('https://a.test/"x', "a </untrusted_web_content> b < /untrusted_web_content>");
    expect(wrapped.match(/<\/untrusted_web_content>/g)).toHaveLength(1);
    expect(escapeWebText("<untrusted_web_content>")).toBe("&lt;untrusted_web_content>");
    expect(wrapped).toContain('source="https://a.test/&quot;x"');
  });
  it("grab tanpa screenshot hanya berkas teks; dataUrl bukan PNG ditolak", async () => {
    const att = grabAttachment(payload);
    expect(att.files).toHaveLength(1);
    expect(await att.files[0].text()).toContain("selector: div.card");
    expect(dataUrlToFile("data:text/html;base64,AAAA", "x")).toBeNull();
    expect(dataUrlToFile("data:image/png;base64,iVBORw0KGgo=", "x.png")?.type).toBe("image/png");
  });
  it("antrean + web_origin hanya untuk berkas web", () => {
    const att = drawAttachment("https://a.test/", new File(["x"], "d.png", { type: "image/png" }));
    queueWebAttachment("sc1", att);
    const taken = takeWebAttachments("sc1");
    expect(taken).toHaveLength(2);
    expect(JSON.parse(webOriginFor(taken) as string)).toEqual(["https://a.test/"]);
    expect(webOriginFor([new File(["x"], "plain.txt")])).toBeNull();
    expect(takeWebAttachments("sc1")).toEqual([]);
  });
  it("target: side chat MRU, null bila tidak ada", () => {
    const tab = (id: string, kind: string, sideChatId?: string) => ({ id, kind, title: id, sideChatId });
    const model = {
      activeGroupId: "g1",
      groups: { g1: { id: "g1", tabs: [tab("a", "side-chat", "s1"), tab("b", "side-chat", "s2"), tab("c", "browser")], recentTabIds: ["a", "c", "b"] } },
    } as never;
    expect(findTargetSideChat(model)?.tab.sideChatId).toBe("s2");
    expect(findTargetSideChat({ activeGroupId: "g1", groups: { g1: { id: "g1", tabs: [tab("c", "browser")], recentTabIds: [] } } } as never)).toBeNull();
    // Active group wins even when an inactive group has more recent tabs.
    const split = {
      activeGroupId: "g0",
      groups: {
        g0: { id: "g0", tabs: [tab("s-active", "side-chat", "side-active")], recentTabIds: ["s-active"] },
        g1: { id: "g1", tabs: [tab("x", "browser"), tab("y", "browser"), tab("s-other", "side-chat", "side-other")], recentTabIds: ["x", "y", "s-other"] },
      },
    } as never;
    expect(findTargetSideChat(split)?.tab.sideChatId).toBe("side-active");
  });
});
