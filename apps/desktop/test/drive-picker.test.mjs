import assert from "node:assert/strict";
import test from "node:test";
import { isDrivePickerUrl, shouldOpenExternally } from "../src/drive-picker.mjs";

const ORIGIN = "http://127.0.0.1:50000";

test("isDrivePickerUrl hanya menerima halaman Picker loopback", () => {
  assert.ok(isDrivePickerUrl(`${ORIGIN}/picker?n=abc_-9`));
  for (const bad of [
    "http://localhost:50000/picker?n=abc", "https://127.0.0.1:50000/picker?n=abc", `${ORIGIN}/picker`, `${ORIGIN}/picker?n=`,
    `${ORIGIN}/picker?n=a&x=1`, `${ORIGIN}/picker?n=a/../b`, `${ORIGIN}/other?n=a`, "http://127.0.0.1:50000@evil.com/picker?n=a",
    "http://127.0.0.1:5/picker?n=a", "http://127.0.0.1.evil.com:50000/picker?n=a", "https://accounts.google.com/o/oauth2/auth",
  ]) assert.equal(isDrivePickerUrl(bad), false, bad);
});

test("shouldOpenExternally meloloskan URL Picker loopback dan tautan https", () => {
  assert.equal(shouldOpenExternally(`${ORIGIN}/picker?n=abc_-9`), true);
  assert.equal(shouldOpenExternally("https://docs.google.com/picker"), true);
  for (const bad of [
    "http://127.0.0.1:50000/other?n=abc", "http://localhost:50000/picker?n=abc", "http://example.com/", "file:///c:/x", "javascript:alert(1)",
  ]) assert.equal(shouldOpenExternally(bad), false, bad);
});
