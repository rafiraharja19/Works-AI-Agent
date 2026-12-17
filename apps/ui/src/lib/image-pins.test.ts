import { describe, expect, it } from "vitest";
import { inheritWebOrigin, queueWebAttachment, takeWebAttachments, webOriginFor } from "@/lib/browser/web-attachment";
import { MAX_PIN_NOTE, MAX_PINS, pinsFromOps, setAnnotation, withPinNotes } from "@/lib/image-pins";
import type { DrawOp } from "@/components/side-chat-draw";

const pin = (text: string): DrawOp => ({ tool: "pin", at: { x: 1, y: 1 }, text });
const png = (name = "a.png") => new File(["x"], name, { type: "image/png" });

describe("image-pins (34.9e)", () => {
  it("pinsFromOps menomori pin berurutan, mengabaikan op lain, memotong catatan dan jumlah", () => {
    const ops: DrawOp[] = [{ tool: "pen", points: [{ x: 0, y: 0 }] }, pin("satu"), pin("x".repeat(MAX_PIN_NOTE + 50)), ...Array.from({ length: 20 }, () => pin("z"))];
    const pins = pinsFromOps(ops);
    expect(pins).toHaveLength(MAX_PINS);
    expect(pins[0]).toEqual({ n: 1, text: "satu" });
    expect(pins[1].text).toHaveLength(MAX_PIN_NOTE);
  });
  it("withPinNotes menambah daftar bernomor ke teks pesan; tanpa catatan tidak mengubah apa pun", () => {
    const file = png("shot.png");
    expect(withPinNotes("hai", [file])).toBe("hai");
    setAnnotation(file, { source: png(), ops: [], pins: [{ n: 1, text: "salah" }, { n: 2, text: "" }, { n: 3, text: "ganti judul" }] });
    const out = withPinNotes("cek ini", [file, null]);
    expect(out).toContain("cek ini\n\nImage notes (shot.png");
    expect(out).toContain("1. salah");
    expect(out).toContain("3. ganti judul");
    expect(out).not.toContain("2.");
    expect(withPinNotes("", [file]).startsWith("Image notes")).toBe(true);
  });
  it("catatan pemilik bukan konten web, tetapi gambar turunan tetap bertanda web:attachment", () => {
    const original = png("web.png");
    queueWebAttachment("sc-pins", { kind: "draw", url: "https://example.com/p", files: [original] });
    takeWebAttachments("sc-pins");
    const next = png("web-pins.png");
    inheritWebOrigin(original, next);
    setAnnotation(next, { source: original, ops: [], pins: [{ n: 1, text: "catatan saya" }] });
    expect(webOriginFor([next])).toBe(JSON.stringify(["https://example.com/p"]));
    expect(withPinNotes("", [next])).not.toContain("untrusted_web_content");
    expect(webOriginFor([png("lokal.png")])).toBeNull();
  });
});
