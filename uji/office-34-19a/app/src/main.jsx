import "./base.css";
const q = new URLSearchParams(location.search);
const opt = Object.fromEntries(q);
document.documentElement.dataset.theme = opt.theme || "light";
const log = (tag, v) => console.log(`${tag} ${JSON.stringify(v)}`);
addEventListener("securitypolicyviolation", (e) => log("CSPV", { dir: e.violatedDirective, uri: e.blockedURI.slice(0, 120), src: (e.sourceFile || "").split("/").pop(), sample: e.sample }));
addEventListener("error", (e) => log("ERR", String(e.message)));
addEventListener("unhandledrejection", (e) => log("ERR", `rejection: ${e.reason?.message ?? e.reason}`));

// Beku utas utama: long task terpanjang dan jeda detak terpanjang.
const perf = { longest: 0, total: 0, gap: 0, last: performance.now(), changed: performance.now() };
new PerformanceObserver((l) => { for (const e of l.getEntries()) { perf.longest = Math.max(perf.longest, e.duration); perf.total += e.duration; perf.changed = performance.now(); } }).observe({ entryTypes: ["longtask"] });
window.__perf = perf;
setInterval(() => { const t = performance.now(); perf.gap = Math.max(perf.gap, t - perf.last - 20); perf.last = t; }, 20);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function quiet(ms = 1500, max = 60000) { const start = performance.now(); perf.changed = start; while (performance.now() - perf.changed < ms && performance.now() - start < max) await sleep(100); }

export async function save(name, bytes) {
  await fetch(`/save?name=${encodeURIComponent(name)}`, { method: "POST", body: bytes });
}

(async () => {
  let t0 = performance.now();
  const report = { info: {} };
  try {
    // Modul pustaka dimuat terpisah (seperti tab Office di Works), lalu berkas, lalu gambar.
    const mod = await { none: async () => ({ run: async () => {} }), silurus: () => import("./silurus.jsx"), docx: () => import("./docx.jsx"), xlsx: () => import("./xlsx.jsx") }[opt.lib]();
    report.importMs = Math.round(performance.now() - t0);
    const bytes = await (await fetch(`/samples/${opt.file}`)).arrayBuffer();
    Object.assign(perf, { longest: 0, total: 0, gap: 0 });
    t0 = performance.now();
    await mod.run({ bytes, opt, host: document.getElementById("root"), report, quiet, save, mark: () => { report.ms = Math.round(performance.now() - t0); } });
    report.ms ??= Math.round(performance.now() - t0);
    report.ok = true;
  } catch (e) {
    report.ms = Math.round(performance.now() - t0);
    report.ok = false;
    report.error = `${e?.name}: ${e?.message}`.slice(0, 400);
  }
  await quiet();
  report.longestTaskMs = Math.round(perf.longest);
  report.blockedTotalMs = Math.round(perf.total);
  report.maxGapMs = Math.round(perf.gap);
  report.text = document.body.innerText.replace(/\s+/g, " ").slice(0, 600);
  report.resources = performance.getEntriesByType("resource").map((r) => [r.name.replace("app://works/", ""), r.decodedBodySize]);
  log("RESULT", report);
})();
