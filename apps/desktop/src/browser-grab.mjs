// Grab page element & Draw on screenshot (Fase 34.9; ADR docs/ARCHITECTURE.md 15, butir "Grab element & Draw on screenshot").
// Skrip injeksi berjalan HANYA di dunia terisolasi (`executeJavaScriptInIsolatedWorld`) milik view partisi `persist:works-browser`, tidak punya jembatan IPC
// (view tanpa preload): hasil kembali lewat nilai balik skrip ke proses main. Halaman tidak bisa memicu pengambilan: hanya IPC terpercaya yang memulai skrip,
// dan klik yang tidak `isTrusted` diabaikan. Pola sorot elemen terinspirasi stablyai/orca (MIT, Lovecast Inc.); kode ditulis ulang untuk Works.

export const GRAB_WORLD_ID = 1001;
export const MAX_GRAB_HTML = 20000;
export const MAX_SELECTOR_LENGTH = 300;
/** Batas satu lampiran gambar (PNG) yang meninggalkan proses main. */
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const MAX_CAPTURE_WIDTH = 1920;

/** Nilai balik skrip: null = dibatalkan. Tanpa `fetch`/XHR/`Image`: tidak ada permintaan jaringan baru. */
export const GRAB_SCRIPT = `(() => {
  const MAX_HTML = ${MAX_GRAB_HTML};
  const state = (globalThis.__worksGrab ??= {});
  if (state.cancel) state.cancel();
  return new Promise((resolve) => {
    const host = document.createElement("div");
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
    const root = host.attachShadow({ mode: "closed" });
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;display:none;box-sizing:border-box;border:2px solid #0a84ff;background:rgba(10,132,255,.12);pointer-events:none";
    const label = document.createElement("div");
    label.style.cssText = "position:fixed;display:none;max-width:90vw;padding:2px 6px;border-radius:4px;background:#0a84ff;color:#fff;font:12px/16px system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none";
    root.append(box, label);
    (document.documentElement || document.body).append(host);
    const part = (el) => {
      let s = el.localName;
      if (el.id) return s + "#" + CSS.escape(el.id);
      for (const c of Array.from(el.classList).slice(0, 2)) s += "." + CSS.escape(c);
      const parent = el.parentElement;
      if (parent && Array.from(parent.children).filter((n) => n.localName === el.localName).length > 1) s += ":nth-of-type(" + (Array.from(parent.children).filter((n) => n.localName === el.localName).indexOf(el) + 1) + ")";
      return s;
    };
    const selectorOf = (el) => {
      const parts = [];
      for (let n = el, d = 0; n && n.nodeType === 1 && d < 3; n = n.parentElement, d++) {
        parts.unshift(part(n));
        if (n.id || n === document.body) break;
      }
      return parts.join(" > ").slice(0, ${MAX_SELECTOR_LENGTH});
    };
    const clean = (el) => {
      const clone = el.cloneNode(true);
      const all = [clone, ...clone.querySelectorAll("*")];
      for (const n of all) {
        if (!n.localName) continue;
        if (n.localName === "input") n.removeAttribute("value");
        else if (n.localName === "textarea") n.textContent = "";
        else if (n.localName === "option") n.removeAttribute("selected");
      }
      for (const n of clone.querySelectorAll("script,input[type=hidden],input[type=password]")) n.remove();
      const html = clone.outerHTML || "";
      return { html: html.slice(0, MAX_HTML), truncated: html.length > MAX_HTML };
    };
    let current = null;
    const pick = (event) => {
      const el = document.elementFromPoint(event.clientX, event.clientY);
      if (!el || el === document.documentElement || el === host) return;
      current = el;
      const r = el.getBoundingClientRect();
      Object.assign(box.style, { display: "block", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
      label.textContent = selectorOf(el) + " · " + Math.round(r.width) + "×" + Math.round(r.height);
      Object.assign(label.style, { display: "block", left: Math.max(0, Math.min(r.left, innerWidth - 120)) + "px", top: (r.top > 24 ? r.top - 22 : r.bottom + 4) + "px" });
    };
    const finish = (value) => {
      for (const [type, fn] of listeners) window.removeEventListener(type, fn, true);
      host.remove();
      state.cancel = null;
      resolve(value);
    };
    const swallow = (event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const listeners = [
      ["mousemove", (e) => e.isTrusted && pick(e)],
      ["mousedown", swallow], ["mouseup", swallow], ["pointerdown", swallow], ["pointerup", swallow], ["auxclick", swallow], ["contextmenu", swallow],
      ["click", (event) => {
        if (!event.isTrusted) return;
        swallow(event);
        if (!current) return;
        const r = current.getBoundingClientRect();
        finish({ selector: selectorOf(current), width: Math.round(r.width), height: Math.round(r.height), rect: { x: r.left, y: r.top, width: r.width, height: r.height }, ...clean(current) });
      }],
      ["keydown", (event) => {
        if (!event.isTrusted) return;
        if (event.key === "Escape") { swallow(event); finish(null); }
      }],
    ];
    for (const [type, fn] of listeners) window.addEventListener(type, fn, true);
    state.cancel = () => finish(null);
  });
})()`;

export const GRAB_CANCEL_SCRIPT = "globalThis.__worksGrab?.cancel?.()";

const int = (value, lo, hi) => (Number.isFinite(value) ? Math.min(hi, Math.max(lo, Math.round(value))) : 0);

/**
 * Validasi ulang hasil skrip (data berasal dari halaman web: tidak tepercaya). Mengembalikan null bila bentuknya salah. Potongan HTML
 * dipotong 20.000 karakter; tidak ada nilai lain yang lolos selain yang terdaftar di sini.
 */
export function sanitizeGrabResult(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.selector !== "string" || typeof raw.html !== "string") return null;
  const html = raw.html.slice(0, MAX_GRAB_HTML);
  const rect = raw.rect && typeof raw.rect === "object" ? raw.rect : {};
  return {
    selector: raw.selector.slice(0, MAX_SELECTOR_LENGTH),
    width: int(raw.width, 0, 100000),
    height: int(raw.height, 0, 100000),
    rect: { x: int(rect.x, -100000, 100000), y: int(rect.y, -100000, 100000), width: int(rect.width, 0, 100000), height: int(rect.height, 0, 100000) },
    html,
    truncated: raw.truncated === true || raw.html.length > MAX_GRAB_HTML,
  };
}

/**
 * NativeImage -> data URL PNG dalam batas ukuran: lebar maksimum dulu, lalu perkecil bertahap sampai muat. Mengembalikan null bila tetap terlalu besar.
 * `image` hanya perlu `getSize()`, `resize({width})`, `toPNG()`.
 */
export function encodePng(image, { maxWidth = MAX_CAPTURE_WIDTH, maxBytes = MAX_ATTACHMENT_BYTES } = {}) {
  let current = image;
  let { width } = current.getSize();
  if (!width) return null;
  if (width > maxWidth) {
    current = current.resize({ width: maxWidth });
    width = maxWidth;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const png = current.toPNG();
    if (png.length <= maxBytes) {
      const size = current.getSize();
      return { dataUrl: `data:image/png;base64,${Buffer.from(png).toString("base64")}`, width: size.width, height: size.height };
    }
    width = Math.floor(width * 0.7);
    if (width < 200) return null;
    current = current.resize({ width });
  }
  return null;
}
