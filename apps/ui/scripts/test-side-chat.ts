import assert from "node:assert/strict";
import { test } from "node:test";
import { parseExplainNotes } from "../src/lib/explain-notes.ts";
import {
  appendTurn,
  applyDraftFrame,
  emptyDraft,
  addTab,
  canAddTab,
  emptyState,
  fromServerTab,
  isSideChatEligible,
  MAX_SIDE_CHAT_TABS,
  newTab,
  patchAssistant,
  removeTab,
  tabTitle,
  toHistory,
  toStoredMessages,
} from "../src/lib/side-chat/model.ts";
import type { SseFrame } from "../src/lib/chat-sse.ts";

const frame = (value: unknown) => value as SseFrame;

await test("tombol /btw hanya untuk jawaban bot final terakhir", () => {
  const messages = [
    { id: "u1", role: "user" },
    { id: "b1", role: "bot" },
    { id: "u2", role: "user" },
    { id: "b2", role: "bot" },
  ];
  assert.equal(isSideChatEligible(messages, "b2"), true);
  assert.equal(isSideChatEligible(messages, "b1"), false);
  assert.equal(isSideChatEligible(messages, "u2"), false);
  assert.equal(isSideChatEligible([...messages.slice(0, 3), { id: "b2", role: "bot", streaming: true }], "b2"), false);
  assert.equal(isSideChatEligible([...messages.slice(0, 3), { id: "b2", role: "bot", error: true }], "b2"), false);
  assert.equal(isSideChatEligible([], "b2"), false);
});

await test("tab: tambah, tutup memilih tetangga, batas jumlah, dan judul bawaan", () => {
  let state = emptyState("c1");
  for (const id of ["a", "b", "c"]) state = addTab(state, newTab(id, "m1"));
  assert.equal(state.activeTabId, "c");
  assert.equal(state.panelOpen, true);
  state = removeTab(state, "c");
  assert.equal(state.activeTabId, "b"); // yang aktif ditutup: tetangga terdekat
  state = removeTab(state, "a");
  assert.equal(state.activeTabId, "b"); // tab non-aktif ditutup: aktif tetap
  state = removeTab(state, "b");
  assert.equal(state.activeTabId, null);
  assert.equal(state.panelOpen, false); // tab habis: panel menutup
  let full = emptyState("c1");
  for (let i = 0; i < MAX_SIDE_CHAT_TABS; i += 1) full = addTab(full, newTab(`t${i}`, null));
  assert.equal(canAddTab(full), false);
  assert.equal(canAddTab(null), true);
  const empty = newTab("x", "m1");
  assert.equal(tabTitle(empty), "New side chat");
  const talked = appendTurn(empty, { id: "u", text: "satu dua tiga empat lima enam tujuh" }, "a", "t");
  assert.equal(tabTitle(talked), "satu dua tiga empat lima enam…");
  assert.equal(tabTitle({ ...talked, title: "Judul" }), "Judul");
});

await test("draf jawaban memakai segmen markdown lalu done.message sebagai teks akhir", () => {
  let draft = emptyDraft();
  let step = applyDraftFrame(draft, frame({ type: "segment_start", segment: { id: "s1", type: "markdown", status: "streaming" } }));
  draft = step.draft;
  step = applyDraftFrame(draft, frame({ type: "segment_delta", id: "s1", text: "Halo " }));
  draft = step.draft;
  step = applyDraftFrame(draft, frame({ type: "segment_delta", id: "s1", text: "dunia" }));
  draft = step.draft;
  assert.equal(step.text, "Halo dunia");
  assert.equal(step.final, false);
  const done = applyDraftFrame(draft, frame({ type: "done", message: "Halo dunia!" }));
  assert.equal(done.text, "Halo dunia!");
  assert.equal(done.final, true);
  assert.equal(done.error, undefined);
});

await test("frame v1 token, galat, dan pengalihan", () => {
  let draft = emptyDraft();
  draft = applyDraftFrame(draft, frame({ type: "token", text: "A" })).draft;
  const second = applyDraftFrame(draft, frame({ type: "token", text: "B" }));
  assert.equal(second.text, "AB");
  const failed = applyDraftFrame(second.draft, frame({ type: "error", message: "gagal" }));
  assert.deepEqual([failed.final, failed.error], [true, "gagal"]);
  const redirect = applyDraftFrame(emptyDraft(), frame({ type: "side_chat_redirect", question: "unduh file" }));
  assert.equal(redirect.draft.redirectQuestion, "unduh file");
  assert.equal(applyDraftFrame(emptyDraft(), frame({ type: "status", stage: "x" })).final, false);
});

await test("riwayat dan isi tersimpan hanya memuat giliran sah; pasangan pengalihan dibuang", () => {
  let tab = newTab("t1", "m1");
  tab = appendTurn(tab, { id: "u1", text: "kenapa?" }, "a1", "2026-10-15T00:00:00Z");
  assert.deepEqual(toHistory(tab), [{ role: "user", text: "kenapa?" }]); // asisten masih streaming
  tab = patchAssistant(tab, "a1", { text: "Karena begitu.", streaming: false });
  tab = appendTurn(tab, { id: "u2", text: "unduh file tadi" }, "a2", "2026-10-15T00:01:00Z");
  tab = patchAssistant(tab, "a2", { text: "Tanyakan di main chat.", streaming: false, redirectQuestion: "unduh file tadi" });
  assert.deepEqual(toHistory(tab).map((turn) => turn.role), ["user", "model", "user"]);
  const stored = toStoredMessages(tab);
  assert.equal(stored.length, 2); // pertanyaan + jawaban pengalihan tidak disimpan
  assert.deepEqual(stored[0], { role: "user", content: "kenapa?", created_at: "2026-10-15T00:00:00Z" });
  tab = patchAssistant(tab, "a1", { error: true });
  assert.equal(toStoredMessages(tab).length, 1);
});

await test("fromServerTab memulihkan tab dan membuang entri rusak", () => {
  const restored = fromServerTab({
    id: "s1",
    anchor_message_id: "m1",
    title: "Judul",
    messages: [
      { role: "user", content: "a", created_at: "t" },
      { role: "system", content: "x" },
      { role: "assistant", content: "" },
      "bukan objek",
      { role: "assistant", content: "b" },
    ],
  });
  assert.ok(restored);
  assert.equal(restored.serverId, "s1");
  assert.equal(restored.title, "Judul");
  assert.deepEqual(restored.messages.map((message) => [message.role, message.text]), [["user", "a"], ["assistant", "b"]]);
  assert.equal(fromServerTab({ messages: [] }), null);
  assert.equal(fromServerTab("bukan objek"), null);
});

await test("parseExplainNotes memvalidasi bentuk, duplikat blok, dan batas", () => {
  const good = { id: "n1", block_index: 2, anchor_quote: "Rumus kecepatan", kind: "reason", title: "Kenapa", body: "Alasan singkat." };
  const notes = parseExplainNotes([
    { ...good, id: "n2", block_index: 5 },
    good,
    { ...good, id: "dup" },
    { ...good, id: "x", block_index: -1 },
    { ...good, id: "y", block_index: 1.5 },
    { ...good, id: "z", block_index: 7, kind: "opini" },
    { ...good, id: "w", block_index: 8, title: "" },
    { ...good, id: "v", block_index: 9, body: "a".repeat(801) },
    { ...good, id: "u", block_index: 10, anchor_quote: " " },
    null,
    "teks",
  ]);
  assert.deepEqual(
    notes.map((note) => [note.id, note.blockIndex, note.kind]),
    [
      ["n1", 2, "reason"],
      ["n2", 5, "reason"],
    ],
  );
  assert.deepEqual(parseExplainNotes(undefined), []);
  assert.deepEqual(parseExplainNotes({ a: 1 }), []);
  const many = Array.from({ length: 10 }, (_, index) => ({ ...good, id: `n${index}`, block_index: index }));
  assert.equal(parseExplainNotes(many).length, 6);
});

test("koma desimal di rumus: dirapatkan dengan {,}; daftar angka berkoma dibiarkan", async () => {
  const { fixDecimalCommas } = await import("../src/lib/math-text.ts");
  const frac = "\\frac{300}{(1+0,10)^1}";
  assert.equal(fixDecimalCommas("PV_1 = " + frac + " = 272,73"), "PV_1 = \\frac{300}{(1+0{,}10)^1} = 272{,}73");
  assert.equal(fixDecimalCommas("h \\approx 10,20 \\text{ m}"), "h \\approx 10{,}20 \\text{ m}");
  assert.equal(fixDecimalCommas("(14,14)^2 / (2 \\cdot 9,8)"), "(14{,}14)^2 / (2 \\cdot 9{,}8)");
  assert.equal(fixDecimalCommas("0,5 + 1,25"), "0{,}5 + 1{,}25");
  assert.equal(fixDecimalCommas("x = 1,2,3"), "x = 1,2,3"); // daftar tiga angka: koma pemisah
  assert.equal(fixDecimalCommas("300,400,500"), "300,400,500");
  assert.equal(fixDecimalCommas("a, b"), "a, b");
  assert.equal(fixDecimalCommas("1{,}5"), "1{,}5"); // sudah benar
});

test("stripInlineMarkdown: judul/salinan kartu tanpa penanda markdown dan $", async () => {
  const { stripInlineMarkdown } = await import("../src/lib/math-text.ts");
  const sin = "\\sin(2\\theta)";
  assert.equal(stripInlineMarkdown("Mengapa **Sudut 45** Spesial?"), "Mengapa Sudut 45 Spesial?");
  assert.equal(stripInlineMarkdown("fungsi $" + sin + "$ bernilai *maksimum* `1`"), "fungsi " + sin + " bernilai maksimum 1");
  assert.equal(stripInlineMarkdown("***penting***  sekali"), "penting sekali");
  assert.equal(stripInlineMarkdown("Harga $5 dan $"), "Harga 5 dan");
  assert.equal(stripInlineMarkdown("   "), "");
});

test("catatan Explain: isi sampai 800 karakter diterima, lebih ditolak", () => {
  const base = { id: "n1", block_index: 0, anchor_quote: "Awal blok", kind: "reason", title: "Judul" };
  assert.equal(parseExplainNotes([{ ...base, body: "a".repeat(800) }]).length, 1);
  assert.equal(parseExplainNotes([{ ...base, body: "a".repeat(801) }]).length, 0);
});

test("rumus statis: deteksi konstruksi tinggi, gaya display, dan pemecahan $$ satu baris menjadi blok", async () => {
  const { isTallMath, toDisplayStyle, SINGLE_LINE_DISPLAY_MATH, displayMathBlock } = await import("../src/lib/math-text.ts");
  const B = String.fromCharCode(92);
  assert.equal(isTallMath(`PV = ${B}frac{300}{(1+r)^t}`), true);
  assert.equal(isTallMath(`NPV = ${B}sum_{t=1}^{n} C_t`), true);
  assert.equal(isTallMath(`${B}int_0^1 x ${B},dx`), true);
  assert.equal(isTallMath(`${B}begin{pmatrix} a & b ${B}end{pmatrix}`), true);
  assert.equal(isTallMath("a^2 + b^2 = c^2"), false);
  assert.equal(isTallMath(`x_1, ${B}alpha, ${B}sqrt{2}`), false);
  assert.equal(isTallMath(`${B}tfrac{1}{2}`), false);
  assert.equal(toDisplayStyle(`${B}frac{a}{b}`), `${B}displaystyle ${B}frac{a}{b}`);
  assert.equal(toDisplayStyle(`${B}displaystyle ${B}frac{a}{b}`), `${B}displaystyle ${B}frac{a}{b}`); // idempoten
  const convert = (text: string) => text.replace(SINGLE_LINE_DISPLAY_MATH, (_m, indent: string, inner: string) => displayMathBlock(indent, inner));
  assert.equal(convert(`Awal\n\n$$R = ${B}frac{a}{b}$$\n\nAkhir`), `Awal\n\n$$\nR = ${B}frac{a}{b}\n$$\n\nAkhir`);
  assert.equal(convert(`  $$x=1$$  `), `  $$\n  x=1\n  $$`); // di dalam butir daftar: indentasi dipertahankan
  assert.equal(convert("Inline $$x$$ di tengah kalimat"), "Inline $$x$$ di tengah kalimat"); // bukan baris sendiri: dibiarkan
  assert.equal(convert("$$\nx\n$$"), "$$\nx\n$$"); // sudah blok: dibiarkan
});
