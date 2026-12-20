import { describe, expect, it } from "vitest";

const files = Object.entries(import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true }) as Record<string, string>);

/** N14b-31: composer tidak lagi terkunci oleh kartu yang menunggu; pesan biasa diantre seperti saat agent bekerja (rencana 14b.16a). */
describe("composer tanpa kunci kartu", () => {
  it("prop awaitingAnswer dan hint 'Answer the question above first' sudah tidak ada", () => {
    const found = files.filter(([, text]) => /awaitingAnswer|answerQuestionFirst/.test(text)).map(([file]) => file);
    expect(found).toEqual([]);
  });

  it("halaman chat menandai composer 'streaming' saat kartu menunggu sehingga pesan diantre", () => {
    const chat = files.find(([file]) => file.endsWith("/chat-pane-content.tsx"))?.[1] ?? "";
    expect(chat).toMatch(/streaming=\{pending \|\| \(Boolean\(activeQuestion\) && answerTarget === null\)\}/);
  });
});
