/**
 * Codemod perataan i18n (14b.18 / L8.6). Mengganti `t("kunci")` dengan teks Inggrisnya, memangkas `useI18n` yang tak terpakai lagi.
 * Hanya kasus aman (rencana-14b-18 §3): kunci literal tanpa/dengan parameter `{n}` dan ternary berkunci literal. Sisanya DILAPORKAN, tidak diubah.
 *
 *   node scripts/flatten-i18n.mjs <berkas-atau-folder>... [--write] [--globals=translate,foundationError]     tanpa --write hanya melapor;
 *   --globals: nama fungsi penerjemah tanpa hook yang panggilan literalnya ikut diratakan
 *
 * Aturan keluaran:
 *   - anak JSX `{t("k")}`            -> teks JSX bila hanya berisi karakter aman, selain itu `{"teks"}`
 *   - atribut JSX `a={t("k")}`       -> `a="teks"` bila aman, selain itu `a={"teks"}`
 *   - lainnya                        -> string literal `"teks"`
 *   - `t("k", { n, total })`          -> template literal `` `... ${n}/${total} ...` ``; `{x}` tanpa pasangan tetap `{x}` (sama dengan `interpolate`)
 *   - `t(a ? "k1" : "k2")`            -> `a ? "teks 1" : "teks 2"` (diberi kurung bila konteksnya menuntut)
 * Panggilan non-literal (template, `t(variabel)`, `as TranslationKey`), `t` yang diteruskan sebagai nilai, dan hook yang tidak
 * didestrukturisasi tidak disentuh: hook dan `t` tetap ada untuk berkas itu (kasus tangan, L8.7).
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));

/** Kamus `en` dari lib/i18n.tsx: kunci -> teks. */
export function loadDictionary(file = join(here, "..", "src", "lib", "i18n.tsx")) {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const dict = new Map();
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === "en" && node.initializer) {
      const obj = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer;
      for (const prop of obj.properties) dict.set(prop.name.text, prop.initializer.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return dict;
}

const JSX_TEXT_SAFE = /^[A-Za-z0-9][A-Za-z0-9 ,.:;!?()/\-–—…+%#*_]*[A-Za-z0-9.!?)…]$|^[A-Za-z0-9]$/;
const ATTR_SAFE = /^[A-Za-z0-9 ,.:;!?()/\-–—…+%#*_]*$/;
const quote = (text) => JSON.stringify(text);
const escapeTemplate = (text) => text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

/** Teks sesudah `interpolate` (lib/i18n.tsx): `{nama}` diganti bila ada di vars, selain itu dibiarkan. */
function buildFromText(text, vars) {
  if (!vars) return { kind: "literal", text };
  const used = new Set();
  const parts = text.split(/(\{\w+\})/);
  let template = "";
  let any = false;
  for (const part of parts) {
    const m = /^\{(\w+)\}$/.exec(part);
    if (m && vars.has(m[1])) {
      template += `\${${vars.get(m[1])}}`;
      used.add(m[1]);
      any = true;
    } else template += escapeTemplate(part);
  }
  if (!any) return { kind: "literal", text };
  return { kind: "template", template, used };
}

/** Parameter `{ n, total: x }` -> Map nama -> teks ekspresi; null bila bentuknya tidak aman. */
function readVars(node) {
  if (!ts.isObjectLiteralExpression(node)) return null;
  const vars = new Map();
  for (const prop of node.properties) {
    if (ts.isShorthandPropertyAssignment(prop)) vars.set(prop.name.text, prop.name.text);
    else if (ts.isPropertyAssignment(prop) && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))) vars.set(prop.name.text, prop.initializer.getText());
    else return null;
  }
  return vars;
}

const simple = (node) => ts.isIdentifier(node) || ts.isNumericLiteral(node) || ts.isStringLiteral(node) || ts.isPropertyAccessExpression(node);

/**
 * Ubah satu sumber. Mengembalikan { output, replaced, skipped: [{line, reason}], hookRemoved }.
 * Dijalankan berulang sampai tak ada perubahan (panggilan `t` bersarang di dalam parameter).
 */
export function flattenSource(text, fileName, dict, globals = []) {
  let current = text;
  const total = { replaced: 0, skipped: [], hookRemoved: 0 };
  for (let pass = 0; pass < 4; pass++) {
    const step = flattenOnce(current, fileName, dict, globals);
    total.skipped = step.skipped;
    total.replaced += step.replaced;
    total.hookRemoved += step.hookRemoved;
    if (step.output === current) break;
    current = step.output;
  }
  return { output: current, ...total };
}

function flattenOnce(text, fileName, dict, globals = []) {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = []; // { start, end, text }
  const skipped = [];
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  let replaced = 0;
  let hookRemoved = 0;

  // 1. hook: const { t, ... } = useI18n();
  const hooks = [];
  const findHooks = (node) => {
    if (ts.isVariableStatement(node) && node.declarationList.declarations.length === 1) {
      const decl = node.declarationList.declarations[0];
      if (decl.initializer && ts.isCallExpression(decl.initializer) && ts.isIdentifier(decl.initializer.expression) && decl.initializer.expression.text === "useI18n") {
        if (ts.isObjectBindingPattern(decl.name)) {
          const tEl = decl.name.elements.find((el) => !el.dotDotDotToken && (el.propertyName ? el.propertyName.getText() : el.name.getText()) === "t");
          if (tEl && ts.isIdentifier(tEl.name)) hooks.push({ statement: node, pattern: decl.name, tEl, tName: tEl.name.text, scope: node.parent });
        } else skipped.push({ line: lineOf(node), reason: "useI18n tidak didestrukturisasi" });
      }
    }
    ts.forEachChild(node, findHooks);
  };
  findHooks(sf);

  for (const hook of hooks) {
    const { tName, scope } = hook;
    const handled = new Set(); // identifier `t` yang tercakup panggilan yang diganti
    const calls = [];
    let shadowed = false;
    const collect = (node) => {
      if ((ts.isFunctionLike(node) && node.parameters?.some((p) => p.name.getText() === tName)) || (ts.isVariableDeclaration(node) && node.name.getText() === tName && node !== hook.statement.declarationList.declarations[0])) {
        shadowed = true;
        return;
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === tName) calls.push(node);
      ts.forEachChild(node, collect);
    };
    collect(scope);
    if (shadowed) {
      skipped.push({ line: lineOf(hook.statement), reason: `nama ${tName} dibayangi di lingkup dalam` });
      continue;
    }
    // Panggilan yang bersarang di dalam argumen panggilan lain ditunda ke putaran berikutnya.
    const nestedIn = (inner, outer) => inner !== outer && inner.getStart() >= outer.getStart() && inner.getEnd() <= outer.getEnd();
    const outermost = calls.filter((c) => !calls.some((o) => nestedIn(c, o)));

    for (const call of outermost) {
      const result = convertCall(call, dict);
      if (result.skip) {
        skipped.push({ line: lineOf(call), reason: result.skip });
        continue;
      }
      edits.push(...placeEdits(call, result.expr, result.isConditional, result.literalText));
      handled.add(call.expression);
      replaced++;
    }

    // 2. sisa referensi `t` (nilai, panggilan yang dilewati, array dependensi)?
    const leftovers = [];
    const walkRefs = (node) => {
      if (ts.isIdentifier(node) && node.text === tName && node !== hook.tEl.name && !handled.has(node)) {
        const p = node.parent;
        const isPropName = (ts.isPropertyAccessExpression(p) && p.name === node) || (ts.isPropertyAssignment(p) && p.name === node) || (ts.isBindingElement(p) && p.propertyName === node);
        if (!isPropName) leftovers.push(node);
      }
      ts.forEachChild(node, walkRefs);
    };
    walkRefs(scope);
    const onlyDeps = leftovers.filter((id) => ts.isArrayLiteralExpression(id.parent) && isDepsArray(id.parent));
    const realLeft = leftovers.filter((id) => !onlyDeps.includes(id));
    if (realLeft.length) {
      skipped.push({ line: lineOf(realLeft[0]), reason: `${tName} masih dipakai sebagai nilai atau panggilan non-literal (${realLeft.length})` });
      continue;
    }
    // t tak terpakai lagi: buang dari array dependensi dan dari destrukturisasi.
    for (const id of onlyDeps) edits.push(removeListItem(id));
    const rest = hook.pattern.elements.filter((el) => el !== hook.tEl);
    if (rest.length === 0) {
      edits.push(removeStatement(hook.statement));
    } else {
      const items = rest.map((el) => el.getText()).join(", ");
      edits.push({ start: hook.pattern.getStart(), end: hook.pattern.getEnd(), text: `{ ${items} }` });
    }
    hookRemoved++;
  }

  // Penerjemah global tanpa hook (mis. `translate("k")`, pembungkus lokal): panggilan literalnya diganti dengan aturan yang sama.
  if (globals.length) {
    const found = [];
    const findGlobals = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && globals.includes(node.expression.text)) found.push(node);
      ts.forEachChild(node, findGlobals);
    };
    findGlobals(sf);
    const nestedIn2 = (inner, outer) => inner !== outer && inner.getStart() >= outer.getStart() && inner.getEnd() <= outer.getEnd();
    for (const call of found.filter((c) => !found.some((o) => nestedIn2(c, o)))) {
      const result = convertCall(call, dict);
      if (result.skip) {
        skipped.push({ line: lineOf(call), reason: result.skip });
        continue;
      }
      edits.push(...placeEdits(call, result.expr, result.isConditional, result.literalText));
      replaced++;
    }
  }

  let output = applyEdits(text, edits);
  output = pruneImport(output, fileName);
  return { output, replaced, skipped, hookRemoved };

  function removeStatement(statement) {
    // Hapus juga baris kosong sisa: dari awal baris sampai akhir baris pernyataan.
    const start = text.lastIndexOf("\n", statement.getStart()) + 1;
    let end = statement.getEnd();
    if (text[end] === "\r") end++;
    if (text[end] === "\n") end++;
    return { start, end, text: "" };
  }

  function removeListItem(id) {
    const arr = id.parent;
    const idx = arr.elements.indexOf(id);
    if (arr.elements.length === 1) return { start: id.getStart(), end: id.getEnd(), text: "" };
    if (idx === 0) return { start: id.getStart(), end: arr.elements[1].getStart(), text: "" };
    return { start: arr.elements[idx - 1].getEnd(), end: id.getEnd(), text: "" };
  }

  function isDepsArray(arr) {
    const call = arr.parent;
    return ts.isCallExpression(call) && ts.isIdentifier(call.expression) && /^use[A-Z]/.test(call.expression.text) && call.arguments[call.arguments.length - 1] === arr;
  }

  /** Bangun ekspresi pengganti. Mengembalikan { expr, isConditional, literalText? } atau { skip }. */
  function convertCall(call, dictionary) {
    if (call.arguments.length < 1 || call.arguments.length > 2) return { skip: "jumlah argumen tak dikenal" };
    let vars = null;
    if (call.arguments.length === 2) {
      vars = readVars(call.arguments[1]);
      if (!vars) return { skip: "parameter bukan objek literal sederhana" };
    }
    const build = (arg) => {
      if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
        const value = dictionary.get(arg.text);
        if (value === undefined) return { skip: `kunci tak ada di kamus: ${arg.text}` };
        const built = buildFromText(value, vars);
        if (vars) {
          // Parameter yang tak dipakai teks dibuang; hanya aman bila ekspresinya sederhana.
          const used = built.used ?? new Set();
          for (const [name, expr] of vars) {
            if (!used.has(name)) {
              const parsed = ts.createSourceFile("x.ts", `(${expr})`, ts.ScriptTarget.Latest, true).statements[0]?.expression?.expression;
              if (!parsed || !simple(parsed)) return { skip: `parameter tak terpakai berekspresi kompleks: ${name}` };
            }
          }
        }
        return built.kind === "literal" ? { expr: quote(built.text), literalText: vars ? null : built.text } : { expr: `\`${built.template}\`` };
      }
      if (ts.isConditionalExpression(arg)) {
        const a = build(arg.whenTrue);
        if (a.skip) return a;
        const b = build(arg.whenFalse);
        if (b.skip) return b;
        return { expr: `${arg.condition.getText()} ? ${a.expr} : ${b.expr}`, conditional: true };
      }
      if (ts.isParenthesizedExpression(arg)) return build(arg.expression);
      return { skip: "kunci non-literal" };
    };
    const out = build(call.arguments[0]);
    if (out.skip) return out;
    return { expr: out.expr, isConditional: !!out.conditional, literalText: out.literalText ?? null };
  }

  /** Tentukan penyuntingan menurut konteks (anak JSX, atribut JSX, atau ekspresi biasa). */
  function placeEdits(call, expr, isConditional, literalText) {
    const parent = call.parent;
    if (ts.isJsxExpression(parent) && parent.expression === call) {
      if (literalText !== null && literalText !== undefined && (ts.isJsxElement(parent.parent) || ts.isJsxFragment(parent.parent))) {
        if (JSX_TEXT_SAFE.test(literalText)) return [{ start: parent.getStart(), end: parent.getEnd(), text: literalText }];
      }
      if (literalText !== null && literalText !== undefined && ts.isJsxAttribute(parent.parent)) {
        if (ATTR_SAFE.test(literalText) ) return [{ start: parent.getStart(), end: parent.getEnd(), text: quote(literalText) }];
      }
      return [{ start: call.getStart(), end: call.getEnd(), text: expr }];
    }
    const needParens = isConditional && !SAFE_PARENTS.some((fn) => fn(parent, call));
    return [{ start: call.getStart(), end: call.getEnd(), text: needParens ? `(${expr})` : expr }];
  }
}

const SAFE_PARENTS = [
  (p, c) => ts.isCallExpression(p) && p.arguments.includes(c),
  (p) => ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isReturnStatement(p) || ts.isParenthesizedExpression(p),
  (p, c) => ts.isArrowFunction(p) && p.body === c,
  (p, c) => ts.isArrayLiteralExpression(p) && p.elements.includes(c),
  (p) => ts.isJsxExpression(p) || ts.isTemplateSpan(p),
  (p, c) => ts.isConditionalExpression(p) && p.condition !== c,
  (p, c) => ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken && p.right === c,
];

function applyEdits(text, edits) {
  const sorted = [...edits].sort((a, b) => b.start - a.start);
  let out = text;
  for (const e of sorted) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

/** Buang `useI18n` dari impor bila tak dipakai lagi; hapus impor bila kosong. */
function pruneImport(text, fileName) {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const decl = sf.statements.find((s) => ts.isImportDeclaration(s) && /(^|\/)i18n$/.test(s.moduleSpecifier.text));
  if (!decl || !decl.importClause?.namedBindings || !ts.isNamedImports(decl.importClause.namedBindings)) return text;
  let used = false;
  const walk = (node) => {
    if (node === decl) return;
    if (ts.isIdentifier(node) && node.text === "useI18n") used = true;
    ts.forEachChild(node, walk);
  };
  walk(sf);
  if (used) return text;
  const els = decl.importClause.namedBindings.elements;
  const keep = els.filter((el) => el.name.text !== "useI18n");
  if (keep.length === els.length) return text;
  if (keep.length === 0 && !decl.importClause.name) {
    let end = decl.getEnd();
    if (text[end] === "\r") end++;
    if (text[end] === "\n") end++;
    return text.slice(0, decl.getStart()) + text.slice(end);
  }
  const items = keep.map((el) => el.getText()).join(", ");
  return text.slice(0, decl.importClause.namedBindings.getStart()) + `{ ${items} }` + text.slice(decl.importClause.namedBindings.getEnd());
}

// ------------------------------------------------------------------ CLI
function* files(path) {
  const st = statSync(path);
  if (st.isDirectory()) {
    for (const entry of readdirSync(path)) yield* files(join(path, entry));
  } else if (/\.(ts|tsx)$/.test(path) && !/\.d\.ts$/.test(path)) yield path;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const globalsArg = args.find((a) => a.startsWith("--globals="));
  const globals = globalsArg ? globalsArg.slice("--globals=".length).split(",") : [];
  const targets = args.filter((a) => !a.startsWith("--"));
  const dict = loadDictionary();
  let replaced = 0;
  let changed = 0;
  const leftovers = [];
  for (const target of targets) {
    for (const file of files(target)) {
      if (file.replaceAll("\\", "/").endsWith("lib/i18n.tsx")) continue;
      const source = readFileSync(file, "utf8");
      if (!/useI18n/.test(source) && !globals.some((g) => source.includes(g))) continue;
      const result = flattenSource(source, file, dict, globals);
      replaced += result.replaced;
      if (result.output !== source) {
        changed++;
        if (write) writeFileSync(file, result.output);
      }
      for (const s of result.skipped) leftovers.push(`${file}:${s.line} ${s.reason}`);
    }
  }
  console.log(`${write ? "ditulis" : "(tanpa --write)"}: ${changed} berkas berubah, ${replaced} panggilan diganti, ${leftovers.length} kasus tersisa`);
  for (const l of leftovers) console.log(`  tangan: ${l}`);
}
