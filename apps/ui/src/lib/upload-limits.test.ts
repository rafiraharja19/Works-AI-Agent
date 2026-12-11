import { describe, expect, it } from "vitest";
import { CHAT_ATTACHMENT_ACCEPT, MAX_MEDIA_FILE_BYTES, MAX_PROCESS_FILE_BYTES, MB, formatSize, isMediaFile, gateAttachFiles, issueForFile, maxProcessBytes } from "./upload-limits";

const file = (name: string, type: string, size: number) => ({ name, type, size }) as File;

describe("formatSize", () => {
  it("memakai satuan yang sesuai", () => {
    expect(formatSize(512)).toBe("512 B");
    expect(formatSize(2048)).toBe("2.0 KB");
    expect(formatSize(5 * 1024 * 1024)).toBe("5 MB");
    expect(formatSize(15 * 1024 * 1024)).toBe("15 MB");
  });
});

describe("audio dan video (15.2-d)", () => {
  it("dikenali dari tipe MIME atau, bila kosong, dari ekstensi", () => {
    expect(isMediaFile(file("rapat.mp3", "audio/mpeg", 1))).toBe(true);
    expect(isMediaFile(file("klip.mp4", "video/mp4", 1))).toBe(true);
    expect(isMediaFile(file("REKAMAN.M4A", "", 1))).toBe(true);
    expect(isMediaFile(file("catatan.txt", "text/plain", 1))).toBe(false);
    expect(isMediaFile(file("foto.png", "image/png", 1))).toBe(false);
  });

  it("batasnya 25 MB untuk media dan 10 MB untuk berkas lain", () => {
    expect(maxProcessBytes(file("a.wav", "audio/wav", 1))).toBe(25 * MB);
    expect(maxProcessBytes(file("a.pdf", "application/pdf", 1))).toBe(MAX_PROCESS_FILE_BYTES);
    expect(issueForFile(file("a.mp4", "video/mp4", 20 * MB))).toBeUndefined();
    expect(issueForFile(file("a.mp4", "video/mp4", MAX_MEDIA_FILE_BYTES + 1))).toBe("too_large");
    expect(issueForFile(file("a.pdf", "application/pdf", 12 * MB))).toBe("too_large");
  });

  it("dipilih lewat picker: audio/* dan video/* ikut dalam accept", () => {
    const accept = CHAT_ATTACHMENT_ACCEPT.split(",");
    expect(accept).toEqual(expect.arrayContaining(["audio/*", "video/*", ".mp3", ".mp4", ".m4a"]));
  });
});

describe("gateAttachFiles", () => {
  const f = (name: string, size: number) => ({ name, type: "text/plain", size }) as File;
  it("menolak berkas besar, jumlah >20, dan total >60 MB", () => {
    expect(gateAttachFiles([], [f("big.txt", 11 * MB)]).errors).toHaveLength(1);
    const twenty = Array.from({ length: 20 }, (_, i) => f(`${i}.txt`, 1));
    expect(gateAttachFiles(twenty, [f("x.txt", 1)]).accepted).toHaveLength(0);
    const fifty = [f("a.txt", 10 * MB), f("b.txt", 10 * MB), f("c.txt", 10 * MB), f("d.txt", 10 * MB), f("e.txt", 10 * MB)];
    const r = gateAttachFiles(fifty, [f("f.txt", 10 * MB), f("g.txt", 1 * MB)]);
    expect(r.accepted.map((x) => x.name)).toEqual(["f.txt"]);
    expect(gateAttachFiles([...fifty, f("f.txt", 10 * MB)], [f("g.txt", 1)]).errors[0]).toMatch(/60 MB/);
  });
});
