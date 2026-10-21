import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/python-runner.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
const { importedModules, isStandalonePython, pyodideIndexUrl } = await import(moduleUrl);

assert.equal(pyodideIndexUrl("http://127.0.0.1:5173/#/chat", true), "http://127.0.0.1:5173/pyodide/");
assert.equal(pyodideIndexUrl("http://127.0.0.1:5173/", false), "https://cdn.jsdelivr.net/pyodide/v314.0.7/full/");

assert.deepEqual(
  importedModules(
    "import math\nimport numpy as np, pandas\nfrom collections import Counter\nfrom os.path import join",
  ),
  ["math", "numpy", "pandas", "collections", "os"],
);

// Berdiri sendiri: stdlib + paket Pyodide populer, tanpa input/berkas/jaringan/placeholder.
for (const code of [
  "print(1 + 1)",
  "def tambah(a, b):\n    return a + b\n\nprint(tambah(2, 3))",
  "import numpy as np\nprint(np.arange(5).sum())",
  "import matplotlib.pyplot as plt\nplt.plot([1, 2, 3])\nplt.show()",
  "from dataclasses import dataclass\n\n@dataclass\nclass User:\n    name: str\n\nprint(User('A'))",
]) {
  assert.equal(isStandalonePython(code), true, code);
}

// Tidak berdiri sendiri: tetap bisa dari menu ⋯, tetapi tombol ▶ tidak tampil langsung.
for (const code of [
  "",
  "nama = input('Nama: ')\nprint(nama)",
  "with open('data.csv') as f:\n    print(f.read())",
  "import requests\nprint(requests.get('https://example.com').status_code)",
  "import os\nos.system('dir')",
  "import subprocess",
  "API_KEY = 'YOUR_API_KEY'",
  "df = pd.read_csv('<nama-file>.csv')",
  "def proses():\n    ...\n",
  "import flask\napp = flask.Flask(__name__)",
  "import tensorflow as tf",
]) {
  assert.equal(isStandalonePython(code), false, code);
}

console.log("OK: python-runner");
