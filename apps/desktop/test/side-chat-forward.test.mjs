import assert from "node:assert/strict";
import test from "node:test";
import { MAX_FORWARD_TEXT, createSideChatWindows, validateForwardText } from "../src/side-chat-window.mjs";

test("R1: validateForwardText menerima string biasa, mengabaikan kosong, menolak non-string, NUL, dan terlalu panjang", () => {
  assert.equal(validateForwardText(undefined), null);
  assert.equal(validateForwardText("   "), null);
  assert.equal(validateForwardText("halo"), "halo");
  for (const bad of [5, {}, [], "a\0b", "x".repeat(MAX_FORWARD_TEXT + 1)]) assert.throws(() => validateForwardText(bad), /teks tidak valid/);
});

test("R1: sendToMain mengirim id tab (+ teks bila ada) ke jendela utama, menutup pengirim, dan menolak teks tak valid sebelum efek apa pun", () => {
  const sent = [];
  const main = { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, focus() {}, webContents: { send: (...args) => sent.push(args) } };
  const sideWindow = { on() {}, close: () => (sideWindow.closed = true), isDestroyed: () => false };
  const windows = createSideChatWindows({ createWindow: () => sideWindow, getMain: () => main });
  windows.open("tab-1");
  assert.throws(() => windows.sendToMain(sideWindow, 5), /teks tidak valid/);
  assert.equal(sideWindow.closed, undefined);
  assert.deepEqual(sent, []);
  windows.sendToMain(sideWindow, "isi pesan");
  assert.deepEqual(sent, [["side-chat:returned-to-main", "tab-1", "isi pesan"]]);
  assert.equal(sideWindow.closed, true);

  const second = { on() {}, close() {}, isDestroyed: () => false };
  const w2 = createSideChatWindows({ createWindow: () => second, getMain: () => main });
  w2.open("tab-2");
  sent.length = 0;
  w2.sendToMain(second);
  assert.deepEqual(sent, [["side-chat:returned-to-main", "tab-2"]]);
});
