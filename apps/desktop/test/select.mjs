// Ekspresi halaman untuk `Select` (tombol role=combobox + listbox role=option), dipakai skrip manual sejak T6.
const q = JSON.stringify;
export const trigger = (label) => `document.querySelector(${q(`[role=combobox][aria-label=${q(label)}]`)})`;
export const option = (name) => `[...document.querySelectorAll('[role=listbox] [role=option]')].find((o) => o.textContent.trim() === ${q(name)})`;
export const valueOf = (label) => `${trigger(label)}?.textContent.trim()`;
/** Buka menu, baca pilihan dan yang terpilih, tutup lagi. Hasilnya Promise: evaluate harus memakai awaitPromise. */
export const stateOf = (label) => `(async () => { const t = ${trigger(label)}; if (!t) return null; const wait = () => new Promise((r) => setTimeout(r, 200)); if (t.getAttribute("aria-expanded") !== "true") { t.click(); await wait(); } const o = [...(document.getElementById(t.getAttribute("aria-controls"))?.querySelectorAll('[role=option]') ?? [])]; const s = { labels: o.map((e) => e.textContent.trim()), checked: o.filter((e) => e.getAttribute("aria-selected") === "true").map((e) => e.textContent.trim()) }; t.click(); await wait(); return s; })()`;
