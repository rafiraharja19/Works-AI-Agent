import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { ARBITRARY_SIZES, ARBITRARY_SIZE_PATTERN } from "./eslint-arbitrary-sizes.js";

/**
 * Aturan desain (docs/design/works-design.md §2–§5 dan §13): kelas Tailwind di string/template hanya boleh memakai token.
 * Dinyalakan bertahap: 14.1-f warna palet mentah dan text-[Npx] = error, transition-all = warn;
 * 14.2-f rounded-[ jadi error dan <button> mentah di luar components/ui diperingatkan; 14.5-e transition-all jadi error. Dua nama aturan karena satu aturan hanya punya satu severity.
 */
const PALETTE = "(amber|emerald|red|green|blue|yellow|orange|rose|sky|indigo|violet|purple|pink|teal|cyan|lime|fuchsia|stone|zinc|slate|gray|neutral)";
const classTokens = {
  meta: { schema: [{ type: "array" }] },
  create(context) {
    const checks = context.options[0].map(({ pattern, message }) => ({ re: new RegExp(pattern), message }));
    const check = (node, text) => {
      for (const { re, message } of checks) if (re.test(text)) context.report({ node, message });
    };
    return {
      Literal: (node) => typeof node.value === "string" && check(node, node.value),
      TemplateElement: (node) => check(node, node.value.raw),
    };
  },
};
/** 29 R1 / 30 R7: ukuran arbitrer literal (`h-[30px]`, `py-[9px]`, ...) hanya yang terdaftar di eslint-arbitrary-sizes.js (alasan per entri). */
const arbitrarySize = {
  meta: { schema: [] },
  create(context) {
    const re = new RegExp(ARBITRARY_SIZE_PATTERN, "g");
    const check = (node, text) => {
      for (const [token] of text.matchAll(re)) {
        if (!Object.hasOwn(ARBITRARY_SIZES, token)) {
          context.report({ node, message: `Ukuran arbitrer ${token} tidak terdaftar: pakai token skala (h-8, py-2, ...) atau daftarkan dengan alasan di eslint-arbitrary-sizes.js. Lihat works-design.md §4.` });
        }
      }
    };
    return {
      Literal: (node) => typeof node.value === "string" && check(node, node.value),
      TemplateElement: (node) => check(node, node.value.raw),
    };
  },
};
/** Lapisan i18n sudah dihapus (14b.18 / L8.8): teks Inggris ditulis langsung. Impor `.../i18n` dan panggilan `useI18n()` kembali = error. */
const noI18nLayer = {
  meta: { schema: [] },
  create(context) {
    const message = "Lapisan i18n sudah dihapus (14b.18): tulis teks Inggris langsung di komponen. Lihat docs/design/rencana-14b-18-perataan-i18n.md.";
    return {
      ImportDeclaration: (node) => /(^|\/)i18n(\.tsx?)?$/.test(String(node.source.value)) && context.report({ node, message }),
      CallExpression: (node) => node.callee.type === "Identifier" && node.callee.name === "useI18n" && context.report({ node, message }),
    };
  },
};
const ERROR_CLASSES = [
  {
    pattern: String.raw`\b(text|bg|border|ring|from|to|via|fill|stroke|divide|outline|decoration|shadow)-` + PALETTE + String.raw`-[0-9]{2,3}\b`,
    message: "Warna palet mentah dilarang: pakai token semantik (text-success, text-warning, bg-warning-bg, text-destructive-text, dst.). Lihat docs/design/works-design.md §2.",
  },
  {
    pattern: String.raw`\btext-\[[0-9.]+(px|rem|em)\]`,
    message: "Ukuran teks arbitrer dilarang: pakai token teks (text-caption, text-footnote, text-callout, text-body, text-headline, text-title). Lihat works-design.md §3.",
  },
  {
    pattern: String.raw`\brounded(-[a-z]{1,2})?-\[`,
    message: "Radius arbitrer dilarang: pakai token radius (rounded-xs 2px dan rounded-sm 4px detail kecil, rounded-md 8px kontrol, rounded-lg 12px kartu, rounded-xl 12px popover, rounded-2xl 16px composer samping/bubble, rounded-3xl 20px composer chat). Lihat works-design.md §4.",
  },
];
ERROR_CLASSES.push({
  pattern: String.raw`(^|[^&\w/])#[0-9a-fA-F]{3,8}\b|\b(rgb|hsl)a?\(|\b(bg|text|border|ring|shadow|fill|stroke)-\[(#|rgb|hsl)|\bshadow-\[`,
  message: "Warna mentah dan shadow arbitrer dilarang di komponen: pakai token (bg-surface, bg-paper, shadow-popover, ...). Pengecualian terdaftar ada di COLOR_LITERAL_FILES. Lihat works-design.md §2.",
});
ERROR_CLASSES.push({
  pattern: String.raw`(^|[^\w-])size-3(\.5)?(?![\w.-])`,
  message: "Ukuran ikon hanya 14/16/20 px: pakai icon-sm, icon-md, atau icon-lg (size-3 dan size-3.5 dihapus). Lihat works-design.md §6 dan Lampiran A A7.",
});
ERROR_CLASSES.push({
  pattern: String.raw`\btransition-all\b`,
  message: "transition-all dilarang: sebut properti yang bergerak (transition-colors, transition-[width], ...) dan pakai duration-(--duration-fast|base) ease-(--ease-standard). Lihat works-design.md §5.",
});
ERROR_CLASSES.push({
  pattern: String.raw`focus(-visible|-within)?:(ring|outline|shadow)|focus-quiet`,
  message: "Tidak ada cincin/outline/cahaya fokus (keputusan pemilik 2026-11-03, 14b.10e-3). Lihat rencana-14b.md.",
});
ERROR_CLASSES.push({
  pattern: String.raw`(^|[^\w-])-?z-(\[?-?\d|auto)`,
  message: "z-<angka> dilarang: pakai skala z-(--z-base|raised|rail|sidechat|modal|menu|toast) dari styles.css (4.8).",
});
const COLOR_LITERAL_FILES = [
  "src/components/chat-artifact-diagram.tsx",
  "src/components/chat-artifact-webapp.tsx",
  "src/components/code-view.tsx", // sorotan Cari kuning dan latar hunk diff
  "src/components/file-type-icon.tsx",
  "src/components/files/google-drive-icon.tsx", // warna merek logo Google Drive (25d.5)
  "src/components/provider-logo.tsx", // warna merek logo provider lokal dan palet cadangan (25d.3)
  "src/components/side-chat-draw.tsx", // warna tinta coretan ikut tergambar di PNG, harus tetap sama di tema terang/gelap (34.9)
  "src/lib/chat-compress.ts",
  "src/lib/code-themes.ts", // palet tema kode (Claude Light/Dark + warna turunan), bukan kelas Tailwind
  "src/lib/compress.ts",
];
// 14b 9.9c: kode berblok hanya lewat CodeView. `<pre>` mentah dilarang kecuali di PRE_EXCEPTION_FILES (teks non-kode atau penyaji khusus).
const PRE_SELECTOR = {
  selector: "JSXOpeningElement[name.name='pre']",
  message: "<pre> mentah dilarang: tampilkan kode dengan CodeView (components/code-view). Pengecualian terdaftar ada di PRE_EXCEPTION_FILES. Lihat rencana-14b-21.md §4a.",
};
const PRE_EXCEPTION_FILES = [
  "src/components/code-view.tsx", // satu-satunya penyaji blok kode
  "src/components/chat-code-block.tsx", // PlainTextRenderer: sumber diagram ASCII + sorotan Cari per baris
  "src/components/chat-attachment-tile.tsx", // miniatur 80px isi berkas teks, bukan blok kode
];
// Tidak ada aturan yang masih berstatus peringatan; aturan baru yang dinyalakan bertahap masuk ke sini dulu.
const WARN_CLASSES = [];

const RESTRICTED_SYNTAX = [
  "error",
  {
    selector: "JSXOpeningElement[name.name='button']",
    message: "<button> mentah: pakai Button (components/ui/button), IconButton, ToolbarButton, atau UnstyledButton. Lihat works-design.md §8 dan Lampiran A A4.",
  },
  {
    selector: "JSXOpeningElement[name.name='select']",
    message: "<select> mentah: pakai Select/Combobox (components/ui/select). Lihat works-design.md §8 dan Lampiran A A4.",
  },
  {
    selector: "JSXOpeningElement[name.name='NativeSelect']",
    message: "NativeSelect sudah dihapus (14b.17g): pakai Select/Combobox (components/ui/select). Lihat works-design.md §8 dan Lampiran A A4.",
  },
  {
    selector: "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'][value.value=/^(checkbox|datetime-local|time|file)$/]",
    message: "<input> bawaan untuk checkbox/tanggal/jam/berkas dilarang (14b.17g): pakai Checkbox/SwitchRow, DateTimeField, TimeField, FilePickButton dari components/ui. Lihat works-design.md §8 dan Lampiran A A4.",
  },
];

export default tseslint.config(
  { ignores: ["dist", ".output", ".vinxi", "supabase/functions"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      works: { rules: { "class-tokens-error": classTokens, "class-tokens-warn": classTokens, "no-i18n-layer": noI18nLayer, "arbitrary-size": arbitrarySize } },
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "works/class-tokens-error": ["error", ERROR_CLASSES],
      "works/no-i18n-layer": "error",
      "works/arbitrary-size": "error",
      "works/class-tokens-warn": ["warn", WARN_CLASSES],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    // <button> dan <select> mentah, window.prompt/alert/confirm, dan hook tanpa dependensi lengkap adalah error (14b.6e).
    // Tombol standar: Button / IconButton / ToolbarButton; permukaan klik lain: UnstyledButton; dialog masukan: PromptDialog / confirmAction.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**", "src/components/icon-button.tsx", "src/components/toolbar-button.tsx", "src/lib/confirm.tsx", "**/*.test.{ts,tsx}"], // confirm.tsx: cadangan window.confirm bila host dialog belum terpasang
    rules: {
      "react-hooks/exhaustive-deps": "error",
      "no-restricted-globals": [
        "error",
        { name: "prompt", message: "Pakai PromptDialog (components/ui/prompt-dialog)." },
        { name: "alert", message: "Pakai toast (sonner) atau dialog." },
        { name: "confirm", message: "Pakai confirmAction (lib/confirm)." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "window", property: "prompt", message: "Pakai PromptDialog (components/ui/prompt-dialog)." },
        { object: "window", property: "alert", message: "Pakai toast (sonner) atau dialog." },
        { object: "window", property: "confirm", message: "Pakai confirmAction (lib/confirm)." },
      ],
      "no-restricted-syntax": [...RESTRICTED_SYNTAX, PRE_SELECTOR],
    },
  },
  {
    // 14b.10e-2: toast hanya lewat lib/notify (galat berkode, Undo); impor `sonner` langsung hanya di Settings, kit.tsx (pembungkus Settings), dan __root.tsx (Toaster).
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/settings/**", "src/lib/notify.ts", "src/components/kit.tsx", "src/components/ui/app-toaster.tsx", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "server-only", message: "TanStack Start does not use the Next.js `server-only` package." },
            { name: "sonner", message: "Pakai notify dari @/lib/notify (hanya galat berkode dan Undo; tanpa toast sukses/info). Lihat 14b.10e-2." },
          ],
        },
      ],
    },
  },
  {
    // 14b 9.9c: pengecualian terdaftar untuk <pre> mentah (alasan di PRE_EXCEPTION_FILES); aturan lain tetap berlaku.
    files: PRE_EXCEPTION_FILES,
    rules: { "no-restricted-syntax": RESTRICTED_SYNTAX },
  },
  {
    // Pengecualian terdaftar untuk literal warna: ikon jenis berkas, tema diagram, sorotan kode, dokumen/iframe berlatar putih, kanvas kompres.
    files: COLOR_LITERAL_FILES,
    rules: { "works/class-tokens-error": ["error", ERROR_CLASSES.filter((entry) => !entry.message.startsWith("Warna mentah dan shadow"))] },
  },
  {
    // Tes boleh menyebut kelas terlarang sebagai string (untuk memastikan kode tidak memakainya).
    files: ["**/*.test.{ts,tsx}"],
    rules: { "works/class-tokens-error": "off", "works/class-tokens-warn": "off", "works/arbitrary-size": "off" },
  },
);
