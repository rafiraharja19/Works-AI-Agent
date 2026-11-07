#!/usr/bin/env node
/**
 * Lembar spesifikasi mockup 14b: pecah tiap <section id> (srcdoc iframe) jadi berkas md.
 * Keluaran deterministik (tanpa tanggal, urutan dokumen). Mockup tidak diubah.
 *
 * Pakai: node scripts/mockup-spec.mjs [--input <html>] [--out <dir>]
 * Berkas keluaran: <out>/_root.md (:root bersama) dan <out>/<id-seksi>.md.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
export const defaultInput = join(repoRoot, "docs", "design", "mockup-14b.html");
export const defaultOut = join(repoRoot, "docs", "design", "mockup-14b-spec");

const NAMED = { lt: "<", gt: ">", quot: '"', amp: "&", apos: "'" };

/** Dekode entitas HTML satu lintasan (srcdoc memakai &lt; &quot; &#x27; dst). */
export function decodeEntities(s) {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return String.fromCodePoint(cp);
    }
    return e in NAMED ? NAMED[e] : m;
  });
}

/** Ambil [{id, doc}] dari tiap <section id="..."> yang punya iframe srcdoc. */
export function parseSections(html) {
  const sections = [];
  for (const m of html.matchAll(/<section id="([^"]+)">([\s\S]*?)<\/section>/g)) {
    const src = /srcdoc="([^"]*)"/.exec(m[2]);
    if (!src) throw new Error(`seksi ${m[1]} tanpa srcdoc`);
    sections.push({ id: m[1], doc: decodeEntities(src[1]) });
  }
  if (sections.length === 0) throw new Error("tidak ada <section id> di mockup");
  return sections;
}

const ROOT_RE = /:root\s*\{[^}]*\}/g;

/** Pecah satu dokumen srcdoc: css (tanpa :root), :root, markup body, dan js ber-.ctl. */
export function splitDoc(doc) {
  const styles = [...doc.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
  const rootBlocks = (styles.match(ROOT_RE) ?? []).join("\n");
  const css = styles.replace(ROOT_RE, "").replace(/\n\s*\n+/g, "\n").trim();

  const bodyOpen = doc.indexOf("<body");
  const bodyStart = doc.indexOf(">", bodyOpen) + 1;
  const firstScript = doc.search(/<script(\s[^>]*)?>/);
  const markup = doc
    .slice(bodyStart, firstScript === -1 ? undefined : firstScript)
    .replace(/<style>[\s\S]*?<\/style>/g, "")
    .trim();

  const bodyTail = doc.slice(bodyStart);
  const scripts = [...bodyTail.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1].trim())
    .filter((s) => s.includes("ctl"));

  const head = doc.slice(0, bodyOpen);
  const link = /<link rel="stylesheet" href="([^"]+)"/.exec(head);

  return { css, rootBlocks, markup, js: scripts.join("\n"), link: link ? link[1] : "" };
}

/** Daftar keadaan: tiap tombol di dalam blok class="ctl". */
export function listStates(markup) {
  const lines = [];
  for (const block of markup.matchAll(/<(div|span|p)\s+class="ctl[^"]*"[^>]*>([\s\S]*?)<\/\1>/g)) {
    const group = /<span class="(?:l|meta)"[^>]*>([\s\S]*?)<\/span>/.exec(block[2]);
    const groupName = group ? group[1].replace(/<[^>]+>/g, "").trim() : "";
    for (const b of block[2].matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
      const label = b[2].replace(/<[^>]+>/g, "").trim();
      const attrs = [...b[1].matchAll(/(data-[\w-]+|id)="([^"]*)"/g)].map((a) => `${a[1]}="${a[2]}"`);
      const prefix = groupName ? `${groupName} ` : "";
      lines.push(`- ${prefix}${label}${attrs.length ? ` (\`${attrs.join(" ")}\`)` : ""}`);
    }
  }
  return lines;
}

function fence(lang, body) {
  if (body.includes("```")) throw new Error("blok kode memuat ``` dan merusak md");
  return "```" + lang + "\n" + body + "\n```";
}

/**
 * Bangun semua berkas keluaran dari HTML mockup.
 * Mengembalikan Map nama-berkas -> isi, urutan dokumen (nama _root.md dulu).
 */
export function buildSpec(html) {
  const sections = parseSections(html);
  const parts = sections.map((s) => ({ id: s.id, ...splitDoc(s.doc) }));
  const sharedRoot = parts[0].rootBlocks;
  const files = new Map();
  const differing = [];

  const sharedLink = parts[0].link;
  files.set(
    "_root.md",
    [
      "# :root bersama mockup 14b",
      "",
      "Token yang sama di semua seksi, diambil dari seksi pertama (`" + parts[0].id + "`). " +
        "Seksi yang :root-nya berbeda menyimpan :root sendiri di blok css.",
      "",
      "Ikon (`<link>` di head, tidak disalin ke css/html):",
      "",
      "`" + sharedLink + "`",
      "",
      fence("css", sharedRoot),
      "",
    ].join("\n"),
  );

  for (const p of parts) {
    const ownRoot = p.rootBlocks !== sharedRoot;
    if (ownRoot) differing.push(p.id);
    const cssBody = ownRoot ? (p.rootBlocks + "\n" + p.css).trim() : p.css;
    const states = listStates(p.markup);
    const out = [
      `# ${p.id}`,
      "",
      "Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.",
      "",
      "## Keadaan (.ctl)",
      "",
      ...(states.length ? states : ["- (tidak ada kontrol .ctl)"]),
      "",
      "## CSS",
      "",
      fence("css", cssBody),
      "",
      "## HTML",
      "",
      fence("html", p.markup),
      "",
    ];
    if (p.js) out.push("## JS", "", fence("js", p.js), "");
    files.set(`${p.id}.md`, out.join("\n"));
  }
  return { files, sectionCount: parts.length, differing };
}

/** Tulis hasil ke folder keluaran; md lama dibersihkan agar tidak ada sisa seksi yang sudah hilang. */
export function writeSpec(files, outDir) {
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) if (f.endsWith(".md")) rmSync(join(outDir, f));
  for (const [name, content] of files) writeFileSync(join(outDir, name), content, "utf8");
}

function argValue(args, flag, fallback) {
  const i = args.indexOf(flag);
  return i === -1 ? fallback : resolve(args[i + 1]);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const input = argValue(args, "--input", defaultInput);
  const outDir = argValue(args, "--out", defaultOut);
  const { files, sectionCount, differing } = buildSpec(readFileSync(input, "utf8"));
  writeSpec(files, outDir);
  console.log(`seksi: ${sectionCount}, berkas: ${files.size}, :root beda: ${differing.length ? differing.join(", ") : "tidak ada"}`);
  console.log(`keluaran: ${outDir}`);
}
