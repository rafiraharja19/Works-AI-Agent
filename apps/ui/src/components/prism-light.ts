import { PrismLight } from "react-syntax-highlighter";
import abnf from "react-syntax-highlighter/dist/esm/languages/prism/abnf";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import batch from "react-syntax-highlighter/dist/esm/languages/prism/batch";
import c from "react-syntax-highlighter/dist/esm/languages/prism/c";
import csv from "react-syntax-highlighter/dist/esm/languages/prism/csv";
import cpp from "react-syntax-highlighter/dist/esm/languages/prism/cpp";
import csharp from "react-syntax-highlighter/dist/esm/languages/prism/csharp";
import css from "react-syntax-highlighter/dist/esm/languages/prism/css";
import dart from "react-syntax-highlighter/dist/esm/languages/prism/dart";
import diff from "react-syntax-highlighter/dist/esm/languages/prism/diff";
import docker from "react-syntax-highlighter/dist/esm/languages/prism/docker";
import dot from "react-syntax-highlighter/dist/esm/languages/prism/dot";
import ebnf from "react-syntax-highlighter/dist/esm/languages/prism/ebnf";
import go from "react-syntax-highlighter/dist/esm/languages/prism/go";
import graphql from "react-syntax-highlighter/dist/esm/languages/prism/graphql";
import hcl from "react-syntax-highlighter/dist/esm/languages/prism/hcl";
import http from "react-syntax-highlighter/dist/esm/languages/prism/http";
import ini from "react-syntax-highlighter/dist/esm/languages/prism/ini";
import java from "react-syntax-highlighter/dist/esm/languages/prism/java";
import javascript from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import json from "react-syntax-highlighter/dist/esm/languages/prism/json";
import jsx from "react-syntax-highlighter/dist/esm/languages/prism/jsx";
import kotlin from "react-syntax-highlighter/dist/esm/languages/prism/kotlin";
import latex from "react-syntax-highlighter/dist/esm/languages/prism/latex";
import log from "react-syntax-highlighter/dist/esm/languages/prism/log";
import lua from "react-syntax-highlighter/dist/esm/languages/prism/lua";
import makefile from "react-syntax-highlighter/dist/esm/languages/prism/makefile";
import markdown from "react-syntax-highlighter/dist/esm/languages/prism/markdown";
import markup from "react-syntax-highlighter/dist/esm/languages/prism/markup";
import matlab from "react-syntax-highlighter/dist/esm/languages/prism/matlab";
import mermaid from "react-syntax-highlighter/dist/esm/languages/prism/mermaid";
import nginx from "react-syntax-highlighter/dist/esm/languages/prism/nginx";
import php from "react-syntax-highlighter/dist/esm/languages/prism/php";
import plantUml from "react-syntax-highlighter/dist/esm/languages/prism/plant-uml";
import powershell from "react-syntax-highlighter/dist/esm/languages/prism/powershell";
import properties from "react-syntax-highlighter/dist/esm/languages/prism/properties";
import python from "react-syntax-highlighter/dist/esm/languages/prism/python";
import r from "react-syntax-highlighter/dist/esm/languages/prism/r";
import regex from "react-syntax-highlighter/dist/esm/languages/prism/regex";
import ruby from "react-syntax-highlighter/dist/esm/languages/prism/ruby";
import rust from "react-syntax-highlighter/dist/esm/languages/prism/rust";
import scss from "react-syntax-highlighter/dist/esm/languages/prism/scss";
import sql from "react-syntax-highlighter/dist/esm/languages/prism/sql";
import swift from "react-syntax-highlighter/dist/esm/languages/prism/swift";
import toml from "react-syntax-highlighter/dist/esm/languages/prism/toml";
import tsx from "react-syntax-highlighter/dist/esm/languages/prism/tsx";
import typescript from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import yaml from "react-syntax-highlighter/dist/esm/languages/prism/yaml";

/**
 * Highlighter ringan: hanya bahasa yang didukung CodeBlock (daftar di `src/lib/prism-language-map.ts`) yang ikut dibundel,
 * bukan ~300 bahasa Prism penuh (227 KB gzip -> 43 KB gzip, terukur). Alias (js, py, sh, html, xml, yml, dst.) berasal
 * dari definisi tiap bahasa; bahasa di luar daftar tidak pernah sampai sini karena CodeBlock menampilkannya sebagai teks polos.
 */
const DEFINITIONS: Record<string, unknown> = {
  abnf,
  bash,
  batch,
  c,
  csv,
  cpp,
  csharp,
  css,
  dart,
  diff,
  docker,
  dot,
  ebnf,
  go,
  graphql,
  hcl,
  http,
  ini,
  java,
  javascript,
  json,
  jsx,
  kotlin,
  latex,
  log,
  lua,
  makefile,
  markdown,
  markup,
  matlab,
  mermaid,
  nginx,
  php,
  "plant-uml": plantUml,
  powershell,
  properties,
  python,
  r,
  regex,
  ruby,
  rust,
  scss,
  sql,
  swift,
  toml,
  tsx,
  typescript,
  yaml,
};

for (const [name, definition] of Object.entries(DEFINITIONS)) {
  PrismLight.registerLanguage(name, definition);
}

export { PrismLight as SyntaxHighlighter };
