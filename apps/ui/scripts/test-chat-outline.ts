import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import {
  ResponseOutlineGate,
  sanitizeResponseOutline,
  outlineEntries,
} from "../src/lib/chat/outline.ts";

const section = { id: "o1", title: "Ringkasan", level: 2, kind: "summary" };
const frame = { type: "response_outline", version: 1, sections: [section] };
for (const [label, bad] of Object.entries({
  null: null,
  version: { ...frame, version: 2 },
  empty: { ...frame, sections: [] },
  oversized: {
    ...frame,
    sections: Array.from({ length: 13 }, (_, i) => ({ ...section, id: `o${i}` })),
  },
  duplicate: { ...frame, sections: [section, section] },
  kind: { ...frame, sections: [{ ...section, kind: "future" }] },
  level: { ...frame, sections: [{ ...section, level: 3 }] },
  title: { ...frame, sections: [{ ...section, title: " " }] },
  longTitle: { ...frame, sections: [{ ...section, title: "x".repeat(201) }] },
  id: { ...frame, sections: [{ ...section, id: "<html>" }] },
})) {
  await test(`malformed outline ignored: ${label}`, () =>
    assert.equal(sanitizeResponseOutline(bad), undefined));
}
await test("titles remain literal data, not parsed markup", () => {
  const title = '<img src=x onerror="alert(1)"> **bold**';
  assert.equal(
    sanitizeResponseOutline({ ...frame, sections: [{ ...section, title }] })?.sections[0].title,
    title,
  );
});
await test("invalid outline doesn't consume the one early slot; duplicate does not replace it", () => {
  const gate = new ResponseOutlineGate();
  assert.equal(gate.receive({ ...frame, version: 2 }), undefined);
  assert.ok(gate.receive(frame));
  assert.equal(gate.receive(frame), undefined);
});
await test("all content/terminal boundaries close the early slot", () => {
  for (const type of [
    "token",
    "segment_start",
    "segment_delta",
    "segment_complete",
    "done",
    "error",
    "ask_user_question",
  ]) {
    const gate = new ResponseOutlineGate();
    gate.receive({ type });
    assert.equal(gate.receive(frame), undefined, type);
  }
});
await test("only real matched headings provide links, previous section done/current active", () => {
  const outline = sanitizeResponseOutline({
    ...frame,
    sections: [
      section,
      { ...section, id: "o2", title: "Langkah" },
      { ...section, id: "o3", title: "Risiko" },
    ],
  })!;
  assert.deepEqual(
    outlineEntries(outline, []).map((x) => x.state),
    ["pending", "pending", "pending"],
  );
  const entries = outlineEntries(outline, [
    { id: "h1", text: " RINGKASAN " },
    { id: "h2", text: "Langkah" },
  ]);
  assert.deepEqual(
    entries.map((x) => x.state),
    ["done", "active", "pending"],
  );
  assert.equal(entries[2].targetId, undefined);
  assert.equal(entries[1].targetId, "h2");
});
await test("duplicates use distinct DOM headings and changed titles stay pending", () => {
  const outline = sanitizeResponseOutline({
    ...frame,
    sections: [section, { ...section, id: "o2" }],
  })!;
  assert.deepEqual(
    outlineEntries(outline, [
      { id: "a", text: "Ringkasan" },
      { id: "b", text: "Ringkasan" },
    ]).map((x) => x.targetId),
    ["a", "b"],
  );
  assert.ok(
    outlineEntries(outline, [{ id: "a", text: "Unexpected heading" }]).every(
      (x) => x.state === "pending" && !x.targetId,
    ),
  );
});
const bundle = await build({
  entryPoints: ["src/lib/chat-sse.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  define: { "import.meta.env": "{}" },
  plugins: [
    {
      name: "offline-sse-auth",
      setup(api) {
        api.onResolve({ filter: /^@\/integrations\/supabase\/client$/ }, () => ({
          path: "auth",
          namespace: "mock",
        }));
        api.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents:
            "export const supabase = { auth: { getSession: async () => ({data:{session:null},error:null}) } };",
          loader: "js",
        }));
      },
    },
  ],
});
const { parseSseChunks } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);
await test("real SSE parser survives every wire split and preserves outline order", () => {
  const wire = `data: ${JSON.stringify(frame)}\n\ndata: ${JSON.stringify({ type: "token", text: "## Ringkasan\n" })}\n\n`;
  for (let i = 1; i < wire.length; i++) {
    const first = parseSseChunks(wire.slice(0, i));
    const second = parseSseChunks(first.rest + wire.slice(i));
    const frames = [...first.frames, ...second.frames];
    assert.deepEqual(
      frames.map((x: { type: string }) => x.type),
      ["response_outline", "token"],
    );
    assert.ok(sanitizeResponseOutline(frames[0]));
  }
});
