import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/scroll-within.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
const { computeScrollTop, scrollElementWithinContainer, SCROLL_SETTLE_FALLBACK_MS } = await import(moduleUrl);

const base = {
  scrollTop: 0,
  containerTop: 100,
  containerHeight: 500,
  targetTop: 100,
  targetHeight: 40,
};

// block "start": target diletakkan di tepi atas area scroll
assert.equal(computeScrollTop({ ...base, targetTop: 400, block: "start" }), 300);
assert.equal(computeScrollTop({ ...base, scrollTop: 250, targetTop: 400, block: "start" }), 550);
// target di atas area tampak (negatif) -> scroll mundur, tidak pernah di bawah 0
assert.equal(computeScrollTop({ ...base, scrollTop: 200, targetTop: 0, block: "start" }), 100);
assert.equal(computeScrollTop({ ...base, scrollTop: 10, targetTop: -500, block: "start" }), 0);
// block "center": target di tengah area scroll
assert.equal(computeScrollTop({ ...base, targetTop: 400, block: "center" }), 300 - (500 - 40) / 2);
assert.equal(computeScrollTop({ ...base, targetTop: 100, block: "center" }), 0, "tidak negatif");
// heading terakhir: hasil boleh melebihi scrollHeight-clientHeight; yang penting browser meng-clamp di area scroll
// (bukan meneruskan sisa ke leluhur overflow-hidden seperti scrollIntoView).
assert.ok(computeScrollTop({ ...base, scrollTop: 900, targetTop: 900, block: "start" }) >= 900);


// onSettled: dipanggil sekali -- langsung bila tak ada gerakan/instan, dan setelah `scrollend` (atau fallback) bila smooth.
globalThis.window = {
  getComputedStyle: (el) => ({ overflowY: el.overflowY ?? "visible" }),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
};
function fakeScene({ scrollTop = 0, scrollHeight = 2000, clientHeight = 500, targetTop = 800 } = {}) {
  const listeners = {};
  const scroller = {
    overflowY: "auto",
    scrollTop,
    scrollHeight,
    clientHeight,
    scrolledTo: null,
    getBoundingClientRect: () => ({ top: 0 }),
    addEventListener: (name, fn) => (listeners[name] = fn),
    removeEventListener: (name) => delete listeners[name],
    scrollTo(options) {
      this.scrolledTo = options;
    },
  };
  const target = {
    parentElement: scroller,
    getBoundingClientRect: () => ({ top: targetTop, height: 30 }),
  };
  scroller.parentElement = null;
  return { scroller, target, listeners };
}
{
  let calls = 0;
  const { target, listeners } = fakeScene();
  scrollElementWithinContainer(target, { behavior: "smooth", onSettled: () => (calls += 1) });
  assert.equal(calls, 0, "smooth: belum selesai sebelum scrollend");
  listeners.scrollend?.();
  listeners.scrollend?.();
  assert.equal(calls, 1, "scrollend memanggil onSettled tepat sekali");
}
{
  let calls = 0;
  const { target } = fakeScene();
  scrollElementWithinContainer(target, { behavior: "auto", onSettled: () => (calls += 1) });
  assert.equal(calls, 1, "perilaku instan: langsung selesai");
}
{
  let calls = 0;
  // heading terakhir: tujuan 1700 di atas batas scroll (2000-500=1500), sudah di 1500 -> tidak ada gerakan -> langsung selesai
  const { target } = fakeScene({ scrollTop: 1500, targetTop: 1200 });
  scrollElementWithinContainer(target, { behavior: "smooth", onSettled: () => (calls += 1) });
  assert.equal(calls, 1, "sudah mentok di ujung: langsung selesai");
}
{
  let calls = 0;
  const { target } = fakeScene();
  scrollElementWithinContainer(target, { behavior: "smooth", onSettled: () => (calls += 1) });
  await new Promise((resolve) => setTimeout(resolve, SCROLL_SETTLE_FALLBACK_MS + 100));
  assert.equal(calls, 1, "tanpa scrollend (Safari): fallback timeout");
}

console.log("OK: scroll-within");
