import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import {
  extractResponseSections,
  collectResponseSections,
  buildSectionPrompt,
  canUseSectionFollowup,
  isLongReadingAnswer,
} from "../src/lib/chat/sections.ts";

const markdown =
  "Pendahuluan\n\n## **Awal**\n\nIsi pertama.\n\n### Detail\n\nTetap bagian awal.\n\n```md\n## Palsu\n```\n\n> ## Kutipan\n> Bukan batas.\n\n## Awal\n\nIsi kedua.\n\n# Topik baru\n\nDi luar bagian kedua.";
await test("section copy includes H3/code/quote; repeated heading and H1 boundaries distinct", () => {
  const sections = extractResponseSections(markdown);
  assert.deepEqual(
    sections.map((s) => s.title),
    ["Awal", "Awal"],
  );
  assert.ok(sections[0].markdown.startsWith("## **Awal**"));
  assert.ok(sections[0].body.includes("## Palsu"));
  assert.ok(sections[0].body.includes("### Detail"));
  assert.equal(sections[1].body, "Isi kedua.");
  assert.ok(!sections[0].body.includes("Isi kedua."));
});
for (const [name, source] of Object.entries({
  tilde: "~~~md\n## Fence\n~~~",
  indent: "    ## Code",
  list: "- Anak:\n\n  ## Nested",
  math: "$$\n## Math\n$$",
  html: "<div>\n## HTML\n</div>",
})) {
  await test(`not a root section: ${name}`, () =>
    assert.equal(extractResponseSections(source).length, 0));
}
await test("setext, closing hashes, links and inline code preserve visible title", () => {
  assert.deepEqual(
    extractResponseSections(
      "Judul\n-----\n\nIsi\n\n## [Tautan](https://example.com) dan `kode` ##\n\nIsi",
    ).map((s) => s.title),
    ["Judul", "Tautan dan kode"],
  );
});
await test("v2 text after a visual joins its original section and offsets remain local", () => {
  const parts = [
    { key: "s1", text: "## Pertama\n\nAwal." },
    { key: "s3", text: "Lanjutan setelah visual.\n\n## Kedua\n\nKedua." },
  ];
  const data = collectResponseSections(parts);
  assert.ok(data.byPosition.get("s1:0")?.body.includes("Lanjutan setelah visual."));
  assert.equal(data.byPosition.get(`s3:${parts[1].text.indexOf("## Kedua")}`)?.body, "Kedua.");
});
await test("CRLF/Unicode offsets and empty section remain bounded correctly", () => {
  const parts = [{ key: "x", text: "## 😃\r\n\r\nIsi\r\n\r\n## Kosong" }];
  const data = collectResponseSections(parts);
  assert.equal(data.sections[0].body, "Isi");
  assert.equal(data.sections[1].body, "");
  assert.equal(data.byPosition.get(`x:${parts[0].text.indexOf("## Kosong")}`)?.title, "Kosong");
});
await test("three follow-ups use localized keys, quoted title and <=800 context, full copy stays intact", () => {
  const section = extractResponseSections('## Judul "aneh"\n\n' + "Isi panjang 🧭 ".repeat(300))[0];
  for (const action of ["simple", "deeper", "diagram"] as const) {
    let values: Record<string, unknown> = {};
    const prompt = buildSectionPrompt(section, action, (key, vars) => {
      values = vars ?? {};
      return String(key) + "|" + String(vars?.excerpt);
    });
    assert.equal(values.title, JSON.stringify(section.title));
    assert.ok(String(values.excerpt).length <= 800);
    assert.ok(
      prompt.includes(
        action === "simple"
          ? "promptSimple"
          : action === "deeper"
            ? "promptDeeper"
            : "promptDiagram",
      ),
    );
    assert.ok(!/[\uD800-\uDBFF]…$/.test(String(values.excerpt)));
    assert.ok(section.markdown.length > 800);
  }
});
await test("long title itself is bounded; empty/short context stays unchanged", () => {
  const section = { title: "x".repeat(500), body: "short", markdown: "", start: 0, end: 0 };
  buildSectionPrompt(section, "simple", (_key, vars) => {
    assert.ok(JSON.parse(String(vars?.title)).length <= 200);
    assert.equal(vars?.excerpt, "short");
    return "test";
  });
});
await test("busy/stale/ask_user guards block sends; safe explicit state enables", () => {
  const guard = { enabled: true, pending: false };
  assert.equal(canUseSectionFollowup(guard), true);
  for (const patch of [
    { enabled: false },
    { pending: true },
    { treeBusy: true },
    { treeStale: true },
    { activeQuestion: {} },
  ])
    assert.equal(canUseSectionFollowup({ ...guard, ...patch }), false);
});
await test("reading threshold excludes short answers, includes long text/structured answer", () => {
  assert.equal(isLongReadingAnswer("Short", 2), false);
  assert.equal(isLongReadingAnswer("x".repeat(1200), 0), true);
  assert.equal(isLongReadingAnswer("Short", 3), true);
});

// Export BUILDER asli (adapter unduhan diganti), untuk snapshot v2/sumber/artefak.
const bundle = await build({
  entryPoints: ["src/lib/chat-export.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "offline-export",
      setup(api) {
        api.onResolve({ filter: /^@\/lib\/files\/save-file$/ }, () => ({
          path: "download",
          namespace: "mock",
        }));
        api.onResolve({ filter: /^@\/lib\/chat-segments$/ }, () => ({
          path: process.cwd() + "/src/lib/chat-segments.ts",
        }));
        api.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: "export const downloadTextFile=()=>{}",
          loader: "js",
        }));
      },
    },
  ],
});
const { buildConversationExport } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);
await test("reading export single snapshot preserves canonical segments/source and excludes other replies", () => {
  const row = {
    role: "assistant",
    content: "stale legacy",
    created_at: "2026-10-09T01:00:00Z",
    response_protocol_version: 2,
    segments: [
      {
        id: "s1",
        type: "markdown",
        status: "complete",
        text: "## Selected version\n\nCanonical content",
      },
    ],
    web_sources: [{ title: "Source", url: "https://example.com" }],
  };
  for (const format of ["markdown", "text"]) {
    const result = buildConversationExport("Snapshot", [row], "en", format);
    assert.ok(result.content.includes("Canonical content"));
    assert.ok(result.content.includes("https://example.com"));
    assert.ok(!result.content.includes("stale legacy"));
    assert.ok(result.filename.endsWith(format === "markdown" ? ".md" : ".txt"));
  }
});
