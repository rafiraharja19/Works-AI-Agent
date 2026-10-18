import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";

// Render the real activity component with real React SSR and ID/EN dictionary.
// A status supplied to the component proves consumer readiness, not a producer.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import { ChatActivityStrip } from './src/components/chat-activity-strip';
      import { getActionPromptTranslations } from './src/lib/i18n';
      export function render(props, lang) {
        const t = (key, vars) => {
          const template = getActionPromptTranslations(key)[lang === 'en' ? 1 : 0];
          return template.replace(/\\{(\\w+)\\}/g, (match, name) => vars && name in vars ? String(vars[name]) : match);
        };
        return renderToStaticMarkup(React.createElement(globalThis.__taskuLanguageContext.Provider,
          { value: { lang, t, locale: lang === 'en' ? 'en-US' : 'id-ID', setLang: () => {} } },
          React.createElement(ChatActivityStrip, props)));
      }
    `,
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  banner: {
    js: `import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(${JSON.stringify(pathToFileURL(resolve("package.json")).href)});`,
  },
  plugins: [
    {
      name: "actual-stage-alias",
      setup(api) {
        api.onResolve({ filter: /^@\/lib\/i18n$/ }, () => ({ path: resolve("src/lib/i18n.tsx") }));
      },
    },
  ],
});
const { render }: { render: (props: Record<string, unknown>, lang: string) => string } =
  await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
  );
const props = {
  stages: ["generating", "drawing_diagram"],
  streaming: true,
  status: "partial",
  startedAt: Date.now(),
  onCancel: () => {},
};
const announcement = (html: string) =>
  html.match(/aria-live="polite" aria-atomic="true">([^<]*)</)?.[1];

for (const [lang, label, cancel] of [
  ["id", "Merapikan diagram…", "Batalkan"],
  ["en", "Refining the diagram…", "Cancel"],
]) {
  await test(`drawing_diagram consumer SSR ${lang}: real localized label, live status and cancel`, () => {
    const html = render(props, lang);
    assert.equal(announcement(html), label);
    assert.ok(html.includes(`aria-label="${cancel}"`));
    assert.ok(html.includes("motion-reduce:animate-none"));
    assert.ok(!html.includes(">drawing_diagram<"));
  });
}
await test("consumer never invents diagram progress from generating stage", () => {
  const html = render({ ...props, stages: ["generating"] }, "id");
  assert.equal(announcement(html), "Menyusun jawaban");
  assert.ok(!html.includes("Merapikan diagram"));
});
await test("later generating stage replaces active diagram announcement", () => {
  const html = render({ ...props, stages: ["drawing_diagram", "generating"] }, "en");
  assert.equal(announcement(html), "Composing answer");
});
for (const status of ["failed", "cancelled", "interrupted", "awaiting_input"]) {
  await test(`diagram stage does not claim completion when ${status}`, () => {
    assert.equal(render({ ...props, streaming: false, status }, "id"), "");
  });
}
await test("final status announces completion, not active drawing", () => {
  const html = render({ ...props, streaming: false, status: "final", durationMs: 2000 }, "en");
  assert.equal(announcement(html), "Done · 2s · 2 stages");
});
await test("no stages and no stream has no activity strip", () => {
  assert.equal(render({ ...props, stages: [], streaming: false, status: "final" }, "id"), "");
});
