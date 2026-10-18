import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/code-block-meta.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
const {
  normalizeCodeLanguage,
  isSupportedLanguage,
  looksLikeDiagram,
  looksLikeFolderTree,
  describeCodeBlock,
  copyTextFor,
  codeBlockMenuFor,
  downloadNameFor,
  downloadBlobText,
  MENU_MIN_LINES,
  LINE_NUMBER_MIN_LINES,
  SEARCH_MIN_LINES,
  SEARCH_MAX_MATCHES,
  findMatches,
  parseFenceMeta,
  parseLineRanges,
  previewKindFor,
  withPreviewCsp,
  PREVIEW_CSP,
  diffLineKind,
  newVersionFromDiff,
  collectTitledFiles,
  safeZipPath,
  pairBeforeAfter,
  hasAsciiFallback,
  toAsciiDiagram,
  expandHints,
  previewCode,
  displayWidth,
  EXPAND_LINE_THRESHOLD,
  EXPAND_PREVIEW_LINES,
  WIDE_COLUMN_THRESHOLD,
} = await import(moduleUrl);

// Normalisasi alias bahasa
for (const [raw, expected] of [
  ["js", "javascript"],
  ["JS", "javascript"],
  ["ts", "typescript"],
  ["py", "python"],
  ["sh", "bash"],
  ["zsh", "bash"],
  ["console", "bash"],
  ["terminal", "bash"],
  ["shell-session", "bash"],
  ["shellsession", "bash"],
  ["yml", "yaml"],
  ["c++", "cpp"],
  ["c#", "csharp"],
  ["dockerfile", "docker"],
  ["containerfile", "docker"],
  ["patch", "diff"],
  ["udiff", "diff"],
  ["env", "dotenv"],
  [".env", "dotenv"],
  ["conf", "ini"],
  ["cfg", "ini"],
  ["editorconfig", "ini"],
  ["https", "http"],
  ["rest", "http"],
  ["regexp", "regex"],
  ["re", "regex"],
  ["tex", "latex"],
  ["tsv", "csv"],
  ["tf", "hcl"],
  ["terraform", "hcl"],
  ["m", "matlab"],
  ["octave", "matlab"],
  ["make", "makefile"],
  ["mk", "makefile"],
  ["bat", "batch"],
  ["cmd", "batch"],
  ["logs", "log"],
  ["graphviz", "dot"],
  ["gv", "dot"],
  ["puml", "plantuml"],
  ["mmd", "mermaid"],
  ["jsonc", "json"],
  ["json5", "json"],
  ["jsonl", "json"],
  ["ndjson", "json"],
  ["plaintext", "text"],
  ["txt", "text"],
  ["ascii", "text"],
  ["", "text"],
  [undefined, "text"],
  [null, "text"],
  ["  SQL  ", "sql"],
]) {
  assert.equal(normalizeCodeLanguage(raw), expected, `normalize(${JSON.stringify(raw)})`);
}

// Bahasa yang didukung vs fallback
assert.equal(isSupportedLanguage("sql"), true);
assert.equal(isSupportedLanguage("hcl"), true);
assert.equal(isSupportedLanguage("text"), false);

// Deteksi diagram: perlu >= 2 baris bertanda struktur
assert.equal(
  looksLikeDiagram("1. Browser --> Server : kirim login\n2. Server --> Browser : token"),
  true,
);
assert.equal(
  looksLikeDiagram("          [ 20 | 40 ]\n         /     |     \\\n   [10|15]  [25|30]  [50|60]"),
  true,
);
assert.equal(looksLikeDiagram("+------+\n| Isi  |\n+------+"), true);
assert.equal(looksLikeDiagram("ERROR gagal konek\nINFO ok"), false);
assert.equal(looksLikeDiagram("satu --> panah saja"), false);
assert.equal(looksLikeDiagram(""), false);

// describeCodeBlock
let d = describeCodeBlock("sql", "SELECT 1;");
assert.deepEqual(d, {
  language: "sql",
  kind: "code",
  highlight: true,
  prismLanguage: "sql",
  languageLabel: "SQL",
  role: null,
});
d = describeCodeBlock("py", "print(1)");
assert.equal(d.language, "python");
assert.equal(d.prismLanguage, "python");
assert.equal(d.languageLabel, "Python");
d = describeCodeBlock("text", "A --> B\nB --> C");
assert.equal(d.kind, "diagram");
assert.equal(d.highlight, false);
assert.equal(d.prismLanguage, null);
assert.equal(d.languageLabel, null);
d = describeCodeBlock(undefined, "cuma teks biasa\nbaris dua");
assert.equal(d.kind, "text");
d = describeCodeBlock("brainfuck", "+[-->-[>>+>-----<<]<--<---]>-.>>.");
assert.equal(d.kind, "code");
assert.equal(d.highlight, false); // fallback teks polos, bukan galat
assert.equal(d.prismLanguage, null);
assert.equal(d.languageLabel, "Brainfuck");
d = describeCodeBlock("<script>alert(1)</script>", "x");
assert.equal(d.languageLabel, "Kode"); // label dari teks mentah model tidak dipercaya
assert.equal(d.highlight, false);

// Semua alias baru menuju bahasa/modul Prism yang benar-benar didaftarkan.
for (const [raw, language, prismLanguage] of [
  ["dockerfile", "docker", "docker"],
  ["containerfile", "docker", "docker"],
  ["patch", "diff", "diff"],
  ["udiff", "diff", "diff"],
  ["env", "dotenv", "bash"],
  [".env", "dotenv", "bash"],
  ["conf", "ini", "ini"],
  ["cfg", "ini", "ini"],
  ["editorconfig", "ini", "ini"],
  ["https", "http", "http"],
  ["rest", "http", "http"],
  ["regexp", "regex", "regex"],
  ["re", "regex", "regex"],
  ["tex", "latex", "latex"],
  ["tsv", "csv", "csv"],
  ["tf", "hcl", "hcl"],
  ["terraform", "hcl", "hcl"],
  ["m", "matlab", "matlab"],
  ["octave", "matlab", "matlab"],
  ["make", "makefile", "makefile"],
  ["mk", "makefile", "makefile"],
  ["bat", "batch", "batch"],
  ["cmd", "batch", "batch"],
  ["logs", "log", "log"],
  ["graphviz", "dot", "dot"],
  ["gv", "dot", "dot"],
  ["puml", "plantuml", "plant-uml"],
  ["mmd", "mermaid", "mermaid"],
  ["jsonc", "json", "json"],
  ["json5", "json", "json"],
  ["jsonl", "json", "json"],
  ["ndjson", "json", "json"],
]) {
  d = describeCodeBlock(raw, "sample");
  assert.equal(d.language, language, `${raw}: bahasa`);
  assert.equal(d.highlight, true, `${raw}: highlight`);
  assert.equal(d.prismLanguage, prismLanguage, `${raw}: prismLanguage`);
}
assert.equal(describeCodeBlock("dockerfile", "FROM node:24").languageLabel, "Dockerfile");
assert.equal(describeCodeBlock("dotenv", "KEY=value").prismLanguage, "bash");
assert.equal(describeCodeBlock("svg", "<svg />").prismLanguage, "markup");
assert.equal(describeCodeBlock("tsv", "a\tb").languageLabel, "TSV");
assert.equal(describeCodeBlock("jsonl", '{}\n{"a":1}').languageLabel, "JSONL");
assert.equal(describeCodeBlock("ndjson", '{}\n{"a":1}').languageLabel, "JSONL");
assert.equal(describeCodeBlock("json5", "{a: 1}").languageLabel, "JSON");

// Peran eksplisit dari fence.
for (const raw of ["output", "stdout", "result", "out"]) {
  d = describeCodeBlock(raw, "done");
  assert.equal(d.role, "output", raw);
  assert.equal(d.highlight, false, raw);
  assert.equal(d.prismLanguage, null, raw);
}
for (const raw of ["stderr", "error", "traceback", "stacktrace"]) {
  d = describeCodeBlock(raw, "failure");
  assert.equal(d.role, "error", raw);
  assert.equal(d.highlight, false, raw);
}
for (const raw of ["tree", "filetree", "directory"]) {
  d = describeCodeBlock(raw, "src/\nindex.ts");
  assert.equal(d.role, "tree", raw);
  assert.equal(d.highlight, false, raw);
}
for (const raw of ["console", "terminal", "shell-session", "shellsession"]) {
  d = describeCodeBlock(raw, "$ npm test");
  assert.equal(d.role, "terminal", raw);
  assert.equal(d.language, "bash", raw);
  assert.equal(d.highlight, true, raw);
  assert.equal(d.prismLanguage, "bash", raw);
}

// Deteksi peran pada fence text/kosong berjalan sebelum deteksi diagram.
const folderTree = "project/\n├── src/\n│   ├── index.ts\n│   └── app.tsx\n└── package.json";
assert.equal(looksLikeFolderTree(folderTree), true);
d = describeCodeBlock("text", folderTree);
assert.equal(d.kind, "text");
assert.equal(d.role, "tree");
const flowWithTreeGlyphs = "Mulai\n├── Validasi masukan\n└── Tampilkan hasil";
assert.equal(looksLikeFolderTree(flowWithTreeGlyphs), false);
d = describeCodeBlock("", flowWithTreeGlyphs);
assert.equal(d.kind, "diagram");
assert.equal(d.role, null);

const salaryFlow =
  "Gaji Rp10.000.000\n   |\n   +--> 50% Kebutuhan   Rp5.000.000\n   +--> 30% Keinginan   Rp3.000.000\n   +--> 20% Tabungan    Rp2.000.000";
assert.equal(looksLikeFolderTree(salaryFlow), false);
d = describeCodeBlock("text", salaryFlow);
assert.equal(d.kind, "diagram");
assert.equal(d.role, null);

const releaseTree = "Rilis\n├── v1.0\n├── v1.1\n└── v2.0";
assert.equal(looksLikeFolderTree(releaseTree), false);
assert.notEqual(describeCodeBlock("text", releaseTree).role, "tree");

// Akhiran file/folder tidak boleh mengubah panah alur menjadi konektor pohon.
for (const arrow of ["+-->", "+--->", "|-->", "|--->", "`-->", "`--->"]) {
  const arrowFlow = `Mulai\n${arrow} input.json\n${arrow} output/`;
  assert.equal(looksLikeFolderTree(arrowFlow), false, arrow);
  d = describeCodeBlock("text", arrowFlow);
  assert.equal(d.kind, "diagram", arrow);
  assert.equal(d.role, null, arrow);
}

for (const connector of ["+--", "|--", "`--"]) {
  const asciiTree = `project/\n${connector} src/\n${connector} index.ts`;
  assert.equal(looksLikeFolderTree(asciiTree), true, connector);
  assert.equal(describeCodeBlock("text", asciiTree).role, "tree", connector);
}

const pythonTraceback =
  'Traceback (most recent call last):\n  File "main.py", line 1, in <module>\nValueError: gagal';
d = describeCodeBlock("text", pythonTraceback);
assert.equal(d.role, "error");
const jsStack = "TypeError: gagal\n    at run (app.js:10:2)\n    at main (index.js:20:3)";
d = describeCodeBlock(undefined, jsStack);
assert.equal(d.role, "error");

// Salin tanpa prompt hanya ketika klasifikasi seluruh blok aman.
const bashCommands = "$ npm install\n$ npm run dev";
assert.equal(
  copyTextFor(describeCodeBlock("bash", bashCommands), bashCommands),
  "npm install\nnpm run dev",
);
const powerShellCommands =
  "PS C:\\repo> Get-ChildItem `\n  | Where-Object { $_.Length -gt 0 }\nPS> Write-Host done";
assert.equal(
  copyTextFor(describeCodeBlock("powershell", powerShellCommands), powerShellCommands),
  "Get-ChildItem `\n  | Where-Object { $_.Length -gt 0 }\nWrite-Host done",
);
const terminalTranscript = "$ npm test\n\n> app@test\nPASS\n$ npm run build\nbuilt";
assert.equal(
  copyTextFor(describeCodeBlock("terminal", terminalTranscript), terminalTranscript),
  "npm test\nnpm run build",
);
const mixedBash = "$ npm install\nadded 1 package";
assert.equal(copyTextFor(describeCodeBlock("bash", mixedBash), mixedBash), mixedBash);
const pythonWithDollar = "$ value = 1\nprint(value)";
assert.equal(
  copyTextFor(describeCodeBlock("python", pythonWithDollar), pythonWithDollar),
  pythonWithDollar,
);

// Expand kondisional (Phase 157)
const lines = (n, text = "x") => Array.from({ length: n }, (_, i) => `${text}${i}`).join("\n");
assert.deepEqual(
  (({ tall, wide }) => ({ tall, wide }))(expandHints(lines(EXPAND_LINE_THRESHOLD))),
  { tall: false, wide: false },
  "tepat di ambang = utuh",
);
assert.equal(
  expandHints(lines(EXPAND_LINE_THRESHOLD + 1)).tall,
  true,
  "satu baris di atas ambang = tall",
);
assert.equal(expandHints(lines(5)).tall, false);
assert.equal(expandHints("a".repeat(WIDE_COLUMN_THRESHOLD)).wide, false);
assert.equal(expandHints("a".repeat(WIDE_COLUMN_THRESHOLD + 1)).wide, true);
assert.equal(expandHints("").tall, false);
assert.equal(expandHints("a\r\nb\r\nc").maxColumns, 1, "CRLF tidak menambah lebar");
assert.equal(displayWidth("abc"), 3);
assert.equal(displayWidth("ああ"), 4, "fullwidth dihitung 2 kolom");
const long = lines(EXPAND_LINE_THRESHOLD + 10);
assert.equal(previewCode(long).split("\n").length, EXPAND_PREVIEW_LINES);
assert.ok(long.startsWith(previewCode(long)));
assert.equal(previewCode("a\nb"), "a\nb");

// Phase 183: batas gambar ASCII backend (maks 32 baris, 80 kolom) harus tampil UTUH tanpa Expand.
assert.ok(
  EXPAND_LINE_THRESHOLD >= 32,
  "ambang Expand tidak boleh di bawah batas baris prompt (32)",
);
assert.ok(WIDE_COLUMN_THRESHOLD >= 80, "ambang lebar tidak boleh di bawah batas kolom prompt (80)");
const NL = String.fromCharCode(10);
const boxLine = "│ Langkah │";
const closedBox = ["┌─────────┐", boxLine, "└───┬─────┘", "    ▼", boxLine].join(NL);
assert.equal(
  describeCodeBlock("text", closedBox).kind,
  "diagram",
  "kotak box-drawing tertutup dikenali sebagai diagram",
);
assert.equal(describeCodeBlock("", closedBox).kind, "diagram");
const maxBlock = Array.from({ length: 32 }, () => "x".repeat(80)).join(NL);
assert.deepEqual(
  (({ tall, wide }) => ({ tall, wide }))(expandHints(maxBlock)),
  { tall: false, wide: false },
  "32 baris x 80 kolom tampil utuh",
);

// Phase 199: ambang menu dan izin tampilan tidak bergantung pada DOM atau penyimpanan.
assert.equal(MENU_MIN_LINES, 4);
assert.equal(LINE_NUMBER_MIN_LINES, 10);
for (const count of [1, 2, 3, 4, 9, 10, 20, 41]) {
  const code = lines(count);
  const options = codeBlockMenuFor(describeCodeBlock("python", code), code);
  assert.deepEqual(
    options,
    {
      showMenu: count >= 4,
      canWrap: true,
      canLineNumbers: count >= 10,
      canSearch: count >= 30,
    },
    `ambang kode ${count} baris`,
  );
}
const diagramMeta = describeCodeBlock("text", "┌───┐\n└───┘");
assert.equal(diagramMeta.kind, "diagram");
assert.deepEqual(codeBlockMenuFor(diagramMeta, "┌───┐\n└───┘"), {
  showMenu: true,
  canWrap: false,
  canLineNumbers: false,
  canSearch: false,
});
for (const raw of ["tree", "output", "error", "text", "unknown-language"]) {
  const code = lines(10);
  const meta = describeCodeBlock(raw, code);
  assert.equal(codeBlockMenuFor(meta, code).canLineNumbers, false, `${raw}: tanpa highlight`);
  assert.equal(codeBlockMenuFor(meta, code).canWrap, raw !== "tree");
}
assert.equal(
  codeBlockMenuFor(describeCodeBlock("python", "a\r\nb\r\nc\r\nd"), "a\r\nb\r\nc\r\nd").showMenu,
  true,
);

// Seluruh peta ekstensi, alias khusus, dan fallback peran.
const extensionCases = {
  python: "py",
  javascript: "js",
  typescript: "ts",
  jsx: "jsx",
  tsx: "tsx",
  bash: "sh",
  powershell: "ps1",
  batch: "bat",
  sql: "sql",
  json: "json",
  jsonl: "jsonl",
  ndjson: "jsonl",
  yaml: "yml",
  toml: "toml",
  html: "html",
  xml: "xml",
  svg: "svg",
  css: "css",
  scss: "scss",
  markdown: "md",
  java: "java",
  kotlin: "kt",
  swift: "swift",
  c: "c",
  cpp: "cpp",
  csharp: "cs",
  go: "go",
  rust: "rs",
  php: "php",
  ruby: "rb",
  dart: "dart",
  r: "R",
  lua: "lua",
  graphql: "graphql",
  diff: "patch",
  ini: "ini",
  properties: "properties",
  http: "http",
  latex: "tex",
  csv: "csv",
  tsv: "tsv",
  hcl: "tf",
  matlab: "m",
  nginx: "conf",
  log: "log",
  dot: "dot",
  plantuml: "puml",
  ebnf: "ebnf",
  abnf: "abnf",
  mermaid: "mmd",
  regex: "txt",
  py: "py",
  js: "js",
  ts: "ts",
};
for (const [raw, ext] of Object.entries(extensionCases)) {
  assert.equal(downloadNameFor(describeCodeBlock(raw, "sample"), raw), `kode.${ext}`, raw);
}
for (const [raw, expected] of [
  ["docker", "Dockerfile"],
  ["dockerfile", "Dockerfile"],
  ["makefile", "Makefile"],
  ["make", "Makefile"],
  ["dotenv", "contoh.env"],
  [".env", "contoh.env"],
  ["tree", "struktur-folder.txt"],
  ["output", "output.txt"],
  ["error", "error.txt"],
  ["text", "teks.txt"],
  ["unknown-language", "teks.txt"],
]) {
  assert.equal(downloadNameFor(describeCodeBlock(raw, "sample"), raw), expected, raw);
}
assert.equal(downloadNameFor(diagramMeta, "text"), "diagram.txt");
assert.equal(
  downloadNameFor(describeCodeBlock("text", "root/\n├── file.ts\n└── app/"), "text"),
  "struktur-folder.txt",
);
const pythonMeta = describeCodeBlock("python", "print(1)");
assert.equal(downloadNameFor(pythonMeta, "python", 'C:\\folder\\bad:*?"<>|.py'), "bad.py");
assert.equal(downloadNameFor(pythonMeta, "python", "src/utils/hello.py"), "hello.py");
assert.equal(downloadNameFor(pythonMeta, "python", "src/???"), "kode.py");
assert.equal(downloadNameFor(pythonMeta, "python", ".."), "kode.py");
assert.equal(downloadNameFor(pythonMeta, "python", ""), "kode.py");
assert.equal(downloadBlobText("a\r\nb\r\n\r\n"), "a\nb\n");
assert.equal(downloadBlobText("a\rb"), "ab\n");
assert.equal(downloadBlobText(""), "\n");
assert.equal(downloadBlobText("a\n"), "a\n");
assert.equal(downloadBlobText("  a\n    b"), "  a\n    b\n");
assert.equal(downloadBlobText(long), long + "\n", "isi penuh, bukan 20 baris pratinjau");

// Cari dalam blok (Phase 200)
{
  const py = describeCodeBlock("python", "x = 1");
  const lines = (n) => Array.from({ length: n }, (_, i) => `baris ${i + 1}`).join("\n");
  assert.equal(SEARCH_MIN_LINES, 30);
  assert.equal(codeBlockMenuFor(py, lines(29)).canSearch, false, "29 baris belum boleh Cari");
  assert.equal(codeBlockMenuFor(py, lines(30)).canSearch, true, "30 baris boleh Cari");
  const diagram = describeCodeBlock("text", "A --> B\nB --> C");
  assert.equal(
    codeBlockMenuFor(diagram, lines(40)).canSearch,
    true,
    "Cari berlaku juga untuk diagram",
  );

  assert.deepEqual(findMatches("abc", "", { caseSensitive: false }), {
    matches: [],
    truncated: false,
  });
  // Literal, bukan regex
  assert.deepEqual(findMatches("a.b axb a.b", "a.b", { caseSensitive: true }).matches, [
    { line: 0, start: 0, end: 3 },
    { line: 0, start: 8, end: 11 },
  ]);
  assert.equal(findMatches("f(x) + (x)", "(x)", { caseSensitive: true }).matches.length, 2);
  assert.equal(findMatches("harga $5 dan $6", "$", { caseSensitive: true }).matches.length, 2);
  // Beda huruf besar/kecil
  assert.equal(findMatches("Data data DATA", "data", { caseSensitive: false }).matches.length, 3);
  assert.equal(findMatches("Data data DATA", "data", { caseSensitive: true }).matches.length, 1);
  // Tanpa tumpang tindih, beberapa per baris, baris CRLF
  assert.deepEqual(
    findMatches("aaaa", "aa", { caseSensitive: true }).matches.map((m) => m.start),
    [0, 2],
  );
  assert.deepEqual(findMatches("satu\r\ndua satu\r\n", "satu", { caseSensitive: true }).matches, [
    { line: 0, start: 0, end: 4 },
    { line: 1, start: 4, end: 8 },
  ]);
  // Baris ke-35 (indeks 34) dari blok 60 baris
  const sixty = lines(60).split("\n");
  sixty[34] = "    target_unik = hitung(x)";
  assert.deepEqual(findMatches(sixty.join("\n"), "target_unik", { caseSensitive: false }).matches, [
    { line: 34, start: 4, end: 15 },
  ]);
  // Batas 1000 hasil
  const many = findMatches("x".repeat(1500), "x", { caseSensitive: true });
  assert.equal(SEARCH_MAX_MATCHES, 1000);
  assert.equal(many.matches.length, 1000);
  assert.equal(many.truncated, true);
}

// Phase 205: ilustrasi fisik dikenali sebagai diagram + salin sebagai ASCII murni
{
  const section = [
    "Penampang pipa",
    "  \u2591\u2591\u2591\u2591\u2591\u2591",
    "  \u2591\u2588\u25cb\u25cb\u2588\u2591",
    "  \u2591\u2591\u2591\u2591\u2591\u2591",
    "\u2591 = insulasi",
  ].join("\n");
  assert.equal(describeCodeBlock("text", section).kind, "diagram", "arsiran + bentuk = diagram");
  const doubleBox = ["\u2554\u2550\u2550\u2557", "\u2551 A\u2551", "\u255a\u2550\u2550\u255d"].join(
    "\n",
  );
  assert.equal(describeCodeBlock("text", doubleBox).kind, "diagram", "kotak ganda = diagram");
  // Daftar berpoin di blok teks BUKAN diagram
  assert.equal(describeCodeBlock("text", "\u2022 satu\n\u2022 dua\n\u2022 tiga").kind, "text");

  const unicode = [
    "\u250c\u2500\u2500\u252c\u2500\u2500\u2510 \u2192 H\u2082O",
    "\u2502\u2588\u2593\u2502\u2592\u2591\u2502 \u25ba e\u207b",
    "\u2514\u2500\u2500\u2534\u2500\u2500\u2518 \u25cb\u25cf\u2022\u00d7",
  ].join("\n");
  const ascii = toAsciiDiagram(unicode);
  assert.equal(ascii, ["+--+--+ > H2O", "|##|+.| > e-", "+--+--+ o@*x"].join("\n"));
  assert.deepEqual(
    ascii.split("\n").map((line) => [...line].length),
    unicode.split("\n").map((line) => [...line].length),
    "lebar per baris tidak berubah",
  );
  assert.ok(
    [...ascii].every((ch) => ch === "\n" || (ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) < 127)),
  );
  assert.equal(toAsciiDiagram("A --> B | teks biasa"), "A --> B | teks biasa", "ASCII tetap utuh");
  assert.equal(hasAsciiFallback("A --> B"), false);
  assert.equal(hasAsciiFallback("A \u2192 B"), true);
}

// Phase 202: meta fence, diff, daftar file, zip path, pasangan sebelum/sesudah
{
  assert.deepEqual(parseFenceMeta(""), {});
  assert.deepEqual(parseFenceMeta('title="src/app.py"'), { title: "src/app.py" });
  assert.deepEqual(parseFenceMeta("title='a b.py' before"), { title: "a b.py", variant: "before" });
  assert.deepEqual(parseFenceMeta("file=main.go after"), { title: "main.go", variant: "after" });
  assert.deepEqual(parseFenceMeta("before"), { variant: "before" });
  assert.equal(parseFenceMeta(`title="${"x".repeat(200)}"`).title.length, 120);

  assert.equal(diffLineKind("+++ b/app.py"), "header");
  assert.equal(diffLineKind("--- a/app.py"), "header");
  assert.equal(diffLineKind("@@ -1,2 +1,2 @@"), "hunk");
  assert.equal(diffLineKind("+baru"), "add");
  assert.equal(diffLineKind("-lama"), "remove");
  assert.equal(diffLineKind(" sama"), "context");
  const diff = [
    "--- a/x.py",
    "+++ b/x.py",
    "@@ -1,3 +1,3 @@",
    " def f(x):",
    "-    return x",
    "+    return x + 1",
    "\\ No newline at end of file",
  ].join("\n");
  assert.equal(newVersionFromDiff(diff), ["def f(x):", "    return x + 1"].join("\n"));

  const md = [
    "Isi `app.py`:",
    '```python title="app.py"',
    "print(1)",
    "```",
    "Lalu:",
    "```html title='templates/index.html'",
    "<h1>Hai</h1>",
    "```",
    "```python",
    "tanpa_title = 1",
    "```",
    '```python title="app.py" before',
    "x = 1",
    "```",
  ].join("\n");
  assert.deepEqual(collectTitledFiles(md), [
    { title: "app.py", language: "python", code: "print(1)" },
    { title: "templates/index.html", language: "html", code: "<h1>Hai</h1>" },
  ]);
  assert.deepEqual(
    collectTitledFiles('```python title="a.py"\nbelum ditutup'),
    [],
    "fence terbuka diabaikan",
  );

  const used = new Set();
  assert.equal(safeZipPath("src/app.py", 0, used), "src/app.py");
  assert.equal(safeZipPath("src/app.py", 1, used), "src/app-2.py");
  assert.equal(safeZipPath("../../etc/passwd", 2, used), "etc/passwd");
  assert.equal(safeZipPath("C:\\Users\\x\\a.txt", 3, used), "Users/x/a.txt");
  assert.equal(safeZipPath("///", 4, used), "file-5.txt");

  // Pasangan berflag
  const flagged = pairBeforeAfter(
    [
      "Ubah fungsi:",
      '```js title="a.js" before',
      "var x = 1;",
      "```",
      "",
      '```js title="a.js" after',
      "const x = 1;",
      "```",
      "Selesai.",
    ].join("\n"),
  );
  const flaggedFence = /^(`{3,})code-compare\n(.*)\n\1$/m.exec(flagged);
  assert.ok(flaggedFence, "fence code-compare dibuat");
  const flaggedPayload = JSON.parse(flaggedFence[2]);
  assert.equal(flaggedPayload.language, "js");
  assert.equal(flaggedPayload.before.code, "var x = 1;");
  assert.equal(flaggedPayload.after.code, "const x = 1;");
  assert.ok(
    flagged.startsWith("Ubah fungsi:") && flagged.endsWith("Selesai."),
    "teks di luar pasangan utuh",
  );

  // Pasangan berbasis heading (gaya yang dipakai model saat flag tidak ditulis)
  const headed = pairBeforeAfter(
    [
      "## Versi Sebelum (Kelas Biasa)",
      "",
      '```python title="user_standard.py"',
      "class User: pass",
      "```",
      "## Versi Sesudah (Dataclass)",
      '```python title="user_dataclass.py"',
      "@dataclass",
      "class User: ...",
      "```",
    ].join("\n"),
  );
  const headedPayload = JSON.parse(/code-compare\n(.*)\n/.exec(headed)[1]);
  assert.equal(headedPayload.before.caption, "Versi Sebelum (Kelas Biasa)");
  assert.equal(headedPayload.after.caption, "Versi Sesudah (Dataclass)");
  assert.equal(headedPayload.after.title, "user_dataclass.py");
  assert.ok(!headed.includes("## Versi"), "heading menjadi caption");

  // Bukan pasangan: bahasa beda, paragraf panjang di antaranya, tanpa kata sebelum/sesudah
  const notPair = [
    "## Sebelum",
    "```python",
    "a = 1",
    "```",
    "## Sesudah",
    "```javascript",
    "a = 1",
    "```",
  ].join("\n");
  assert.equal(pairBeforeAfter(notPair), notPair);
  const longBetween = [
    '```js title="a.js" before',
    "a",
    "```",
    "Ini paragraf penjelasan yang sangat panjang sekali sehingga jelas bukan sekadar heading pemisah antar blok.",
    '```js title="a.js" after',
    "b",
    "```",
  ].join("\n");
  assert.equal(pairBeforeAfter(longBetween), longBetween);
  const plain = ["```python", "a = 1", "```", "", "```python", "b = 2", "```"].join("\n");
  assert.equal(pairBeforeAfter(plain), plain);

  // Kode berisi triple backtick -> fence luar lebih panjang
  const nested = pairBeforeAfter(
    ["```markdown before", "isi ``` di dalam", "```", "```markdown after", "isi baru", "```"].join(
      "\n",
    ),
  );
  assert.ok(/^````+code-compare/m.test(nested), "fence luar memakai >= 4 backtick");
}

// Phase 209: sorot baris dari meta fence
{
  assert.deepEqual(parseLineRanges("3,5-7"), [3, 5, 6, 7]);
  assert.deepEqual(
    parseLineRanges(" 2 , 2, 9-8, 0, x "),
    [2],
    "rentang terbalik/nol/teks diabaikan",
  );
  assert.equal(parseLineRanges("1-100000").length, 500, "dibatasi 500 baris");
  assert.deepEqual(parseFenceMeta("{3,5-7}").highlight, [3, 5, 6, 7]);
  assert.deepEqual(parseFenceMeta('title="app.py" {2}').highlight, [2]);
  assert.equal(parseFenceMeta('title="app.py" {2}').title, "app.py");
  assert.deepEqual(parseFenceMeta('hl="1,4"').highlight, [1, 4]);
  assert.deepEqual(parseFenceMeta("highlight=2-3").highlight, [2, 3]);
  assert.equal(parseFenceMeta('title="app.py"').highlight, undefined);
}

// Phase 211: pratinjau HTML/SVG
{
  assert.equal(previewKindFor("html", "<!DOCTYPE html>\n<html><body>Hai</body></html>"), "html");
  assert.equal(
    previewKindFor("html", '<!-- contoh -->\n<html lang="id"><body></body></html>'),
    "html",
  );
  assert.equal(
    previewKindFor("html", "<div>potongan</div>"),
    null,
    "potongan HTML tidak dipratinjau",
  );
  assert.equal(previewKindFor("svg", '<svg viewBox="0 0 10 10"><circle r="4"/></svg>'), "svg");
  assert.equal(
    previewKindFor("xml", '<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    "svg",
  );
  assert.equal(previewKindFor("svg", '<svg viewBox="0 0 10 10">'), null, "SVG belum ditutup");
  assert.equal(previewKindFor("python", "<!DOCTYPE html><html></html>"), null);
  assert.equal(previewKindFor("html", "x".repeat(200_001)), null);
  const withHead = withPreviewCsp(
    "<!DOCTYPE html><html><head><title>A</title></head><body></body></html>",
  );
  assert.ok(
    withHead.includes(`<head><meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`),
  );
  assert.ok(withPreviewCsp("<html><body></body></html>").includes("<html><head><meta"));
  assert.ok(PREVIEW_CSP.includes("default-src 'none'"));
}

console.log("OK: code-block-meta");
