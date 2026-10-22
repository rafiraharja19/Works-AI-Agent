import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

async function load(relativePath) {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL(relativePath, import.meta.url))],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
  });
  const url = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
  return import(url);
}

const { listSupportedLanguages } = await load("../src/lib/code-block-meta.ts");
const { PRISM_MODULE_FOR } = await load("../src/lib/prism-language-map.ts");

// 1) Daftar bahasa berwarna == kunci peta modul (tidak boleh ada bahasa yang didukung tapi tak terdaftar, atau sebaliknya)
assert.deepEqual(
  Object.keys(PRISM_MODULE_FOR).sort(),
  listSupportedLanguages(),
  "kunci peta != SUPPORTED_LANGUAGES",
);

// 2) Setiap modul Prism benar-benar ada di node_modules
for (const [language, moduleName] of Object.entries(PRISM_MODULE_FOR)) {
  const relative = `react-syntax-highlighter/dist/esm/languages/prism/${moduleName}.js`;
  const candidates = [`../node_modules/${relative}`, `../../../node_modules/${relative}`].map((path) => fileURLToPath(new URL(path, import.meta.url)));
  assert.ok(candidates.some((file) => existsSync(file)), `modul Prism hilang untuk ${language}: ${moduleName}`);
}

// 3) Setiap modul yang dipetakan di-import & didaftarkan di prism-light.ts (cegah lupa mendaftar)
const { readFile } = await import("node:fs/promises");
const source = await readFile(
  fileURLToPath(new URL("../src/components/prism-light.ts", import.meta.url)),
  "utf8",
);
const definitions = source.match(
  /const DEFINITIONS: Record<string, unknown> = \{([\s\S]*?)\n\};/,
)?.[1];
assert.ok(definitions, "objek DEFINITIONS tidak ditemukan di prism-light.ts");

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

for (const moduleName of new Set(Object.values(PRISM_MODULE_FOR))) {
  const escapedModule = escapeRegExp(moduleName);
  const imported = source.match(
    new RegExp(`import\\s+([A-Za-z_$][\\w$]*)\\s+from\\s+"[^"]*languages/prism/${escapedModule}"`),
  );
  assert.ok(imported, `prism-light.ts tidak meng-import ${moduleName}`);
  const identifier = imported[1];
  const registrationPattern =
    identifier === moduleName
      ? new RegExp(`(?:^|\\n)\\s*${escapeRegExp(identifier)},`, "m")
      : new RegExp(`["']${escapedModule}["']\\s*:\\s*${escapeRegExp(identifier)}(?:,|\\s*$)`, "m");
  assert.match(definitions, registrationPattern, `prism-light.ts tidak mendaftarkan ${moduleName}`);
}

console.log(
  `OK: prism-language-map (${Object.keys(PRISM_MODULE_FOR).length} bahasa, ${new Set(Object.values(PRISM_MODULE_FOR)).size} modul)`,
);
