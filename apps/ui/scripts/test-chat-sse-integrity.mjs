import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const sourcePath = new URL("../src/lib/chat-sse.ts", import.meta.url);
const storePath = new URL("../src/lib/chat-store.ts", import.meta.url);
const sourceFile = fileURLToPath(sourcePath);
const storeFile = fileURLToPath(storePath);

const bundle = await build({
  entryPoints: [sourceFile],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  define: { "import.meta.env": "{}" },
  plugins: [
    {
      name: "stub-supabase",
      setup(api) {
        api.onResolve({ filter: /^@\/integrations\/supabase\/client$/ }, () => ({
          path: "supabase-stub",
          namespace: "test-stub",
        }));
        api.onLoad({ filter: /.*/, namespace: "test-stub" }, () => ({
          contents:
            "export const supabase = { auth: { getSession: async () => ({ data: { session: null }, error: null }) } };",
          loader: "js",
        }));
      },
    },
  ],
});

const bundledSource = bundle.outputFiles[0].text;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundledSource).toString("base64")}`;
const { parseSseChunks } = await import(moduleUrl);

const paragraph =
  "Jawaban panjang tetap utuh — angka 123.456, rumus a/(1+r)^n, emoji 🧭📚, " +
  'kutip "jelas", baris baru\nserta karakter Indonesia: áéíóú. ';
const expected = Array.from({ length: 450 }, (_, index) => `${index + 1}. ${paragraph}`).join("\n");
const codepoints = Array.from(expected);
const tokenParts = [];
for (let index = 0; index < codepoints.length; index += 73) {
  tokenParts.push(codepoints.slice(index, index + 73).join(""));
}

const wireText =
  tokenParts.map((text) => `data: ${JSON.stringify({ type: "token", text })}\n\n`).join("") +
  `data: ${JSON.stringify({
    type: "done",
    conversation_id: "fixture",
    message_id: "fixture-message",
    model: "fixture-model",
    route: "fixture-route",
    sources: null,
    web_sources: null,
    images: null,
    message: expected,
  })}\n\n`;

const bytes = new TextEncoder().encode(wireText);
const splitPattern = [1, 2, 3, 5, 8, 13, 21, 34, 7, 4];
const decoder = new TextDecoder();
let buffer = "";
let offset = 0;
let splitIndex = 0;
const frames = [];

while (offset < bytes.length) {
  const size = splitPattern[splitIndex % splitPattern.length];
  const next = Math.min(bytes.length, offset + size);
  buffer += decoder.decode(bytes.slice(offset, next), { stream: true });
  const parsed = parseSseChunks(buffer);
  frames.push(...parsed.frames);
  buffer = parsed.rest;
  offset = next;
  splitIndex += 1;
}

if (buffer.trim()) {
  const parsed = parseSseChunks(`${buffer}\n\n`);
  frames.push(...parsed.frames);
}

const reconstructed = frames
  .filter((frame) => frame.type === "token")
  .map((frame) => frame.text)
  .join("");
const done = frames.findLast((frame) => frame.type === "done");

assert.ok(done, "Frame done harus ditemukan.");
assert.equal(
  Buffer.compare(Buffer.from(reconstructed, "utf8"), Buffer.from(expected, "utf8")),
  0,
  "Gabungan token harus identik byte-for-byte.",
);
assert.equal(
  Buffer.compare(Buffer.from(done.message, "utf8"), Buffer.from(expected, "utf8")),
  0,
  "done.message harus identik byte-for-byte.",
);

const storeSource = await readFile(storeFile, "utf8");
assert.equal(
  [...storeSource.matchAll(/finalText \+= frame\.text;/g)].length,
  2,
  "Jalur utama dan resume harus mengappend setiap token.",
);
assert.equal(
  [...storeSource.matchAll(/frame\.message \?\? finalText/g)].length,
  2,
  "Jalur utama dan resume harus menerima final message tanpa pemotongan.",
);
assert.doesNotMatch(
  storeSource,
  /finalText\s*=\s*finalText\.(?:slice|substring)|finalText\.length\s*>/,
  "Store tidak boleh menerapkan batas panjang tersembunyi.",
);

console.log(
  `PASS — ${Buffer.byteLength(expected, "utf8")} byte direkonstruksi identik dari ${tokenParts.length} frame token.`,
);
console.log(`Source parser: ${pathToFileURL(sourceFile).href}`);
