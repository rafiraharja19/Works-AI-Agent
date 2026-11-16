/**
 * Inventaris lapisan i18n (L8.5 / 18a). Hanya membaca `src`; tidak mengubah apa pun.
 *   node scripts/inventaris-i18n.mjs            ringkasan angka + kunci mati + kunci ganda + kasus tangan
 *   node scripts/inventaris-i18n.mjs --dead     hanya daftar kunci mati (satu per baris, untuk skrip penghapus)
 * Kunci "dipakai" bila literalnya muncul di mana pun di `src` (selain kamus), atau bila awalan sebuah potongan string/template
 * di `src` cocok dengan awal kunci (kunci disusun dinamis, mis. `bot.mode_${mode}`). Sengaja konservatif: lebih baik kunci mati
 * tersisa daripada kunci hidup terhapus.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const srcDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const dictFile = join(srcDir, "lib", "i18n.tsx");

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full;
  }
}
const rel = (file) => relative(srcDir, file).replaceAll("\\", "/");
const parse = (file) => ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

// 1. kamus
const dict = new Map(); // kunci -> nilai
{
  const sf = parse(dictFile);
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === "en" && node.initializer) {
      const obj = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer;
      for (const prop of obj.properties) dict.set(prop.name.text, prop.initializer.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

// 2. pemakaian
const literalStrings = new Set(); // semua string literal di src selain kamus
const fragments = new Set(); // potongan template / string yang bisa jadi awalan kunci dinamis
const calls = { literal: 0, literalVars: 0, ternary: [], template: [], other: [] };
const files = { useI18n: new Set(), t: new Set(), TranslationKey: new Set(), Translate: new Set(), translate: new Set(), Lang: new Set(), lang: new Set(), locale: new Set(), getActionPromptTranslations: new Set(), roleLabel: new Set() };
const dataKeys = []; // medan *Key
const importers = [];

for (const file of walk(srcDir)) {
  if (file === dictFile) continue;
  const name = rel(file);
  const sf = parse(file);
  const at = (node) => `${name}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) literalStrings.add(node.text);
    if (ts.isTemplateExpression(node)) {
      fragments.add(node.head.text);
      for (const span of node.templateSpans) fragments.add(span.literal.text);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken && ts.isStringLiteral(node.left)) fragments.add(node.left.text);
    if (ts.isImportDeclaration(node) && /(^|\/)i18n"?$/.test(node.moduleSpecifier.text)) {
      importers.push(name);
      for (const el of node.importClause?.namedBindings?.elements ?? []) {
        const id = (el.propertyName ?? el.name).text;
        if (id in files) files[id].add(name);
      }
    }
    if (ts.isIdentifier(node)) {
      if (node.text === "useI18n") files.useI18n.add(name);
      if (node.text === "TranslationKey") files.TranslationKey.add(name);
      if (node.text === "Translate" && importers.includes(name)) files.Translate.add(name);
    }
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && /^(labelKey|promptKey|i18nKey|titleKey|descriptionKey)$|Key$/.test(node.name.text) && ts.isStringLiteral(node.initializer) && dict.has(node.initializer.text)) dataKeys.push(`${at(node)} ${node.name.text}: "${node.initializer.text}"`);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === "t" || node.expression.text === "translate")) {
      files.t.add(name);
      const arg = node.arguments[0];
      if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
        calls.literal++;
        if (node.arguments.length > 1) calls.literalVars++;
      } else if (arg && ts.isConditionalExpression(arg)) calls.ternary.push(at(node));
      else if (arg && ts.isTemplateExpression(arg)) calls.template.push(`${at(node)} ${arg.getText()}`);
      else if (arg) calls.other.push(`${at(node)} ${node.getText().slice(0, 80)}`);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === "getActionPromptTranslations") files.getActionPromptTranslations.add(name);
      if (node.expression.text === "roleLabel") files.roleLabel.add(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

const prefixes = [...fragments].filter((f) => f.length >= 4);
const used = (key) => literalStrings.has(key) || prefixes.some((p) => key.startsWith(p));
const dead = [...dict.keys()].filter((key) => !used(key));
const byValue = new Map();
for (const [key, value] of dict) byValue.set(value, [...(byValue.get(value) ?? []), key]);
const dupes = [...byValue].filter(([, keys]) => keys.length > 1);

if (process.argv.includes("--dead")) {
  console.log(dead.join("\n"));
  process.exit(0);
}
const lines = readFileSync(dictFile, "utf8").split("\n").length;
console.log(`lib/i18n.tsx: ${lines} baris, ${dict.size} kunci kamus`);
console.log(`panggilan t(/translate( : literal ${calls.literal} (dengan parameter ${calls.literalVars}), ternary ${calls.ternary.length}, template ${calls.template.length}, lain ${calls.other.length}`);
for (const [k, v] of Object.entries(files)) if (v.size) console.log(`berkas ${k}: ${v.size}`);
console.log(`impor lib/i18n: ${importers.length} berkas`);
console.log(`kunci mati: ${dead.length}; kunci ganda (nilai sama): ${dupes.length} kelompok`);
console.log("\n## ternary\n" + calls.ternary.join("\n"));
console.log("\n## template literal\n" + calls.template.join("\n"));
console.log("\n## non-literal lain\n" + calls.other.join("\n"));
console.log("\n## kunci di data (medan *Key)\n" + dataKeys.join("\n"));
console.log("\n## kunci mati\n" + dead.join("\n"));
console.log("\n## kunci ganda\n" + dupes.map(([value, keys]) => `${JSON.stringify(value)}: ${keys.join(", ")}`).join("\n"));
