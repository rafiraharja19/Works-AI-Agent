import assert from "node:assert/strict";
import test from "node:test";
import { isDrivePickerUrl, isPickerNavigationAllowed, pickerSessionOf, createDrivePickerWindows } from "../src/drive-picker.mjs";

const ORIGIN = "http://127.0.0.1:50000";

test("isDrivePickerUrl hanya menerima halaman Picker loopback", () => {
  assert.ok(isDrivePickerUrl(`${ORIGIN}/picker?n=abc_-9`));
  for (const bad of [
    "http://localhost:50000/picker?n=abc", "https://127.0.0.1:50000/picker?n=abc", `${ORIGIN}/picker`, `${ORIGIN}/picker?n=`,
    `${ORIGIN}/picker?n=a&x=1`, `${ORIGIN}/picker?n=a/../b`, `${ORIGIN}/other?n=a`, "http://127.0.0.1:50000@evil.com/picker?n=a",
    "http://127.0.0.1:5/picker?n=a", "http://127.0.0.1.evil.com:50000/picker?n=a", "https://accounts.google.com/o/oauth2/auth",
  ]) assert.equal(isDrivePickerUrl(bad), false, bad);
});

test("navigasi dikunci ke origin Picker dan domain Google yang dibutuhkan", () => {
  for (const ok of [`${ORIGIN}/picker?n=x`, `${ORIGIN}/result`, "https://apis.google.com/js/api.js", "https://docs.google.com/picker?x=1", "https://ssl.gstatic.com/a.js", "https://content.googleapis.com/x"]) {
    assert.equal(isPickerNavigationAllowed(ok, ORIGIN), true, ok);
  }
  for (const bad of [
    "https://accounts.google.com/signin", "http://apis.google.com/js/api.js", "https://evil.com/", "https://google.com.evil.com/", "https://evilgoogle.com/",
    "https://user:pw@docs.google.com/", "http://127.0.0.1:50001/picker?n=x", `${ORIGIN}/admin`, "file:///c:/x", "data:text/html,x", "javascript:1", "not a url",
  ]) assert.equal(isPickerNavigationAllowed(bad, ORIGIN), false, bad);
});

test("pickerSessionOf mengambil origin dan nonce", () => {
  assert.deepEqual(pickerSessionOf(`${ORIGIN}/picker?n=abc-1`), { origin: ORIGIN, nonce: "abc-1" });
});

test("cancelSession mengirim POST /result cancel dengan nonce", async () => {
  const calls = [];
  const w = createDrivePickerWindows({ fetchImpl: async (u, i) => calls.push([u, i]) });
  await w.cancelSession(ORIGIN, "n1");
  assert.equal(calls[0][0], `${ORIGIN}/result`);
  assert.equal(calls[0][1].headers["X-Picker-Nonce"], "n1");
  assert.equal(calls[0][1].body, '{"action":"cancel"}');
});

test("open menolak URL non-Picker tanpa membuat jendela", () => {
  let made = 0;
  const w = createDrivePickerWindows({ BrowserWindow: function () { made++; } });
  assert.equal(w.open({}, "https://example.com/"), null);
  assert.equal(made, 0);
});
