// Ukur ukuran gzip Shiki (14b 9.7a). Jalankan dari akar repo: node docs/status/uji-14b/p9-7/ukur-shiki.mjs
// Tiap berkas dibundel sendiri dengan esbuild (minify, ESM), lalu di-gzip (level 9). "mandiri" = termasuk dependensi
// relatif yang ikut terbundel; "sendiri" = hanya modul itu (import relatif dibiarkan eksternal).
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { existsSync } from "node:fs";

const kb = (n) => (n / 1024).toFixed(2);
const themes = `github-light github-light-high-contrast pierre-light light-plus one-light catppuccin-latte solarized-light vitesse-light min-light rose-pine-dawn slack-ochin github-dark github-dark-dimmed github-dark-high-contrast pierre-dark dark-plus one-dark-pro dracula dracula-soft catppuccin-mocha nord solarized-dark vitesse-dark min-dark monokai tokyo-night night-owl rose-pine ayu-dark slack-dark`.split(" ");
// Bahasa Works (prism-language-map.ts) -> id Shiki; null = tidak ada di Shiki.
const langs = { javascript: "javascript", typescript: "typescript", jsx: "jsx", tsx: "tsx", python: "python", bash: "bash", sql: "sql", json: "json", yaml: "yaml", toml: "toml", html: "html", xml: "xml", css: "css", scss: "scss", markdown: "markdown", java: "java", kotlin: "kotlin", swift: "swift", c: "c", cpp: "cpp", csharp: "csharp", go: "go", rust: "rust", php: "php", ruby: "ruby", dart: "dart", r: "r", powershell: "powershell", docker: "docker", diff: "diff", graphql: "graphql", lua: "lua", svg: "xml", dotenv: "dotenv", ini: "ini", properties: "properties", http: "http", regex: "regexp", latex: "latex", csv: "csv", hcl: "hcl", matlab: "matlab", makefile: "makefile", nginx: "nginx", batch: "batch", log: "log", dot: null, plantuml: null, ebnf: null, abnf: null, mermaid: "mermaid" };

async function size(entry, external = []) {
  const r = await build({ entryPoints: [entry], bundle: true, minify: true, format: "esm", write: false, external, logLevel: "silent" });
  const code = r.outputFiles[0].contents;
  return { raw: code.length, gz: gzipSync(code, { level: 9 }).length };
}
const row = (cols) => console.log("| " + cols.join(" | ") + " |");

console.log("## Mesin");
for (const [nama, kode] of [
  ["core (createHighlighterCore) saja", `import {createHighlighterCore} from "@shikijs/core"; console.log(createHighlighterCore)`],
  ["core + engine JS (regex JS)", `import {createHighlighterCore} from "@shikijs/core"; import {createJavaScriptRegexEngine} from "@shikijs/engine-javascript"; console.log(createHighlighterCore, createJavaScriptRegexEngine)`],
  ["core + engine Oniguruma (wasm inline)", `import {createHighlighterCore} from "@shikijs/core"; import {createOnigurumaEngine} from "@shikijs/engine-oniguruma"; import wasm from "shiki/wasm"; console.log(createHighlighterCore, createOnigurumaEngine, wasm)`],
]) {
  const { build: b } = await import("esbuild");
  const r = await b({ stdin: { contents: kode, resolveDir: process.cwd() }, bundle: true, minify: true, format: "esm", write: false, logLevel: "silent" });
  const c = r.outputFiles[0].contents;
  row([nama, kb(c.length), kb(gzipSync(c, { level: 9 }).length)]);
}

console.log("\n## Tema (gzip KB)");
row(["tema", "raw KB", "gzip KB"]);
let tot = 0;
for (const t of themes) {
  const f = `node_modules/@shikijs/themes/dist/${t}.mjs`;
  if (!existsSync(f)) { row([t, "-", "TIDAK ADA"]); continue; }
  const s = await size(f); tot += s.gz; row([t, kb(s.raw), kb(s.gz)]);
}
console.log(`total tema ada: ${kb(tot)} KB gzip`);

console.log("\n## Grammar (gzip KB)");
row(["bahasa Works", "id Shiki", "sendiri raw KB", "sendiri gzip KB", "mandiri gzip KB"]);
let totS = 0; const seen = new Set();
for (const [w, id] of Object.entries(langs)) {
  if (!id) { row([w, "-", "-", "-", "TIDAK ADA"]); continue; }
  const f = `node_modules/@shikijs/langs/dist/${id}.mjs`;
  const a = await size(f, ["./*"]); const m = await size(f);
  if (!seen.has(id)) { totS += a.gz; seen.add(id); }
  row([w, id, kb(a.raw), kb(a.gz), kb(m.gz)]);
}
console.log(`total grammar unik (sendiri, ${seen.size} berkas): ${kb(totS)} KB gzip`);

// Gabungan: semua grammar Works yang ada, dibundel bersama (dependensi dipakai bersama), dan satu tema terang + satu gelap.
{
  const ids = [...new Set(Object.values(langs).filter(Boolean))];
  const impor = (dir, xs) => xs.map((x, i) => `import * as ${dir}${i} from "./node_modules/@shikijs/${dir}/dist/${x}.mjs"; console.log(${dir}${i});`).join("\n");
  const r = await build({ stdin: { contents: impor("langs", ids), resolveDir: process.cwd() }, bundle: true, minify: true, format: "esm", write: false, logLevel: "silent" });
  console.log(`\nSemua ${ids.length} grammar Works bersama: ${kb(r.outputFiles[0].contents.length)} KB raw, ${kb(gzipSync(r.outputFiles[0].contents, { level: 9 }).length)} KB gzip`);
}

// Prism sekarang (prism-light.ts: PrismLight + 49 bahasa), dibundel sendiri.
{
  const r = await build({ entryPoints: ["apps/ui/src/components/prism-light.ts"], bundle: true, minify: true, format: "esm", write: false, logLevel: "silent", external: ["react"] });
  const c = r.outputFiles[0].contents;
  console.log(`\nPrism (prism-light.ts): ${kb(c.length)} KB raw, ${kb(gzipSync(c, { level: 9 }).length)} KB gzip`);
}

// Simulasi code-splitting: core + engine JS statis, tema dan grammar dimuat malas (import dinamis) -> chunk terpisah.
{
  const dyn = [...themes.filter((t) => !t.startsWith("pierre")).map((t) => `"@shikijs/themes/${t}"`), ...["typescript", "python", "bash", "json", "markdown"].map((l) => `"@shikijs/langs/${l}"`)];
  const kode = `import {createHighlighterCore} from "@shikijs/core"; import {createJavaScriptRegexEngine} from "@shikijs/engine-javascript";
export const h = () => createHighlighterCore({engine: createJavaScriptRegexEngine()});
export const muat = [${dyn.map((d) => `() => import(${d})`).join(",")}];`;
  const r = await build({ stdin: { contents: kode, resolveDir: process.cwd() }, bundle: true, splitting: true, outdir: "out", minify: true, format: "esm", write: false, logLevel: "silent", conditions: ["import"] });
  const awal = r.outputFiles.find((f) => /stdin/.test(f.path)) ?? r.outputFiles[0];
  console.log(`Chunk awal (core + engine JS + glue; tema & grammar malas): ${kb(awal.contents.length)} KB raw, ${kb(gzipSync(awal.contents, { level: 9 }).length)} KB gzip; chunk malas: ${r.outputFiles.length - 1}`);
}
