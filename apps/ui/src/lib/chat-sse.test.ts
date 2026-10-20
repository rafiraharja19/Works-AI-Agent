import { describe, expect, it } from "vitest";
import { parseSseChunks } from "./chat-sse";

describe("parseSseChunks", () => {
  it("membaca frame yang diawali baris id (Last-Event-ID) dari backend", () => {
    const { frames, rest } = parseSseChunks(
      'id: 1\ndata: {"type": "status", "stage": "context"}\n\nid: 2\ndata: {"type": "token", "text": "Halo"}\n\n',
    );
    expect(frames).toEqual([
      { type: "status", stage: "context" },
      { type: "token", text: "Halo" },
    ]);
    expect(rest).toBe("");
  });

  it("tetap membaca frame tanpa id dan menahan frame yang belum lengkap", () => {
    const { frames, rest } = parseSseChunks('data: {"type": "token", "text": "a"}\n\ndata: {"type": "tok');
    expect(frames).toEqual([{ type: "token", text: "a" }]);
    expect(rest).toBe('data: {"type": "tok');
  });

  it("mengabaikan komentar, frame korup, dan menerima CRLF", () => {
    const { frames } = parseSseChunks(': ping\n\ndata: {bukan json}\n\nid: 3\r\ndata: {"type": "done"}\r\n\n');
    expect(frames).toEqual([{ type: "done" }]);
  });
});
