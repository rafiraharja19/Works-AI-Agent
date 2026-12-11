import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ count: 0, bytes: 0, error: vi.fn() }));
vi.mock("@/lib/notify", () => ({ notify: { error: state.error } }));
vi.mock("@/lib/chat-store", () => ({
  addCompressedChatAttachment: () => {
    state.count += 1;
  },
  chatAttachmentCount: () => state.count,
  chatAttachmentBytes: () => state.bytes,
}));

import { attachChatFile } from "./chat-dropzone";
import { MAX_FILES_PER_MESSAGE } from "@/lib/upload-limits";

const small = () => new File(["x"], "a.txt", { type: "text/plain" });

describe("batas lampiran per pesan", () => {
  beforeEach(() => {
    state.count = 0;
    state.bytes = 0;
    state.error.mockClear();
  });

  it("batas 20: berkas ke-20 diterima, ke-21 ditolak dengan toast", () => {
    expect(MAX_FILES_PER_MESSAGE).toBe(20);
    for (let i = 0; i < 20; i++) expect(attachChatFile(small())).toBe(true);
    expect(state.error).not.toHaveBeenCalled();
    expect(attachChatFile(small())).toBe(false);
    expect(state.error).toHaveBeenCalledWith("At most 20 files per message.");
    expect(state.count).toBe(20);
  });

  it("total di atas 60 MB ditolak dengan toast untuk berkas yang tidak dikompres", () => {
    state.bytes = 55 * 1024 * 1024;
    const big = new File([new Uint8Array(6 * 1024 * 1024)], "b.csv", { type: "text/csv" });
    expect(attachChatFile(big)).toBe(false);
    expect(state.error).toHaveBeenCalledWith("Attachments are limited to 60 MB in total per message.");
    expect(attachChatFile(small())).toBe(true);
  });
});
