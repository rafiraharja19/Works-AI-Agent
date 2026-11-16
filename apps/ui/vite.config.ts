/// <reference types="vitest/config" />
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

/**
 * Python berjalan di Web Worker dalam iframe sandbox beroigin opak (Origin: null), sehingga memuat runtime Pyodide dari
 * aplikasi sendiri adalah permintaan lintas-origin. Hanya folder /pyodide/ (berkas publik, tanpa rahasia) yang diberi
 * Access-Control-Allow-Origin; sisanya tetap mengikuti aturan bawaan Vite. Di Electron, penangan protokol app:// harus
 * melakukan hal yang sama untuk /pyodide/ (Fase 8f).
 */
function pyodideCors(): Plugin {
  const middleware = (req: { url?: string }, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    if (req.url?.startsWith("/pyodide/")) res.setHeader("Access-Control-Allow-Origin", "*");
    next();
  };
  return {
    name: "works-pyodide-cors",
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}

/**
 * Dokumen statis untuk iframe sandbox runner Python di aplikasi desktop: CSP aplikasi melarang skrip inline, dan `srcdoc`
 * mewarisi CSP induk, jadi iframe memuat /python-frame.html yang memanggil /python-frame.js (sumber yang sama dengan
 * jalur srcdoc di browser; lihat src/lib/python-frame.js).
 */
function pythonFrame(): Plugin {
  const script = readFileSync(new URL("./src/lib/python-frame.js", import.meta.url), "utf8");
  const html = '<!doctype html><meta charset="utf-8"><title>python-runner</title><script src="./python-frame.js"></script>';
  const files: Record<string, [string, string]> = { "/python-frame.js": ["text/javascript; charset=utf-8", script], "/python-frame.html": ["text/html; charset=utf-8", html] };
  return {
    name: "works-python-frame",
    configureServer: (server) =>
      void server.middlewares.use((req, res, next) => {
        const entry = files[req.url?.split("?")[0] ?? ""];
        if (!entry) return next();
        res.setHeader("Content-Type", entry[0]);
        res.end(entry[1]);
      }),
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "python-frame.js", source: script });
      this.emitFile({ type: "asset", fileName: "python-frame.html", source: html });
    },
  };
}

// SPA statis: tidak ada server Node. Data lewat backend FastAPI lokal (lihat src/lib/api.ts).
export default defineConfig({
  // Electron memuat dari file build / app://works; path relatif agar aset tidak bergantung pada root server.
  base: "./",
  plugins: [pyodideCors(), pythonFrame(), // Vitest memuat komponen rute secara eager: dengan code splitting, render pertama menunggu import dinamis chat.tsx (~5 dtk, belasan dtk di runner padat) di dalam tes (T-12).
    tanstackRouter({ target: "react", autoCodeSplitting: !process.env["VITEST"] }), react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // 5173 = origin yang diizinkan backend (services/agent/config.py).
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  build: { outDir: "dist", sourcemap: false },
  // Runner CI satu mesin dengan pekerjaan lain (build, suite backend): tes yang memulai eslint atau memindai ratusan berkas pernah lewat 5 dtk (bawaan) dan gagal tanpa ada kode yang salah.
  test: { testTimeout: 30_000, hookTimeout: 30_000, setupFiles: ["./src/test/setup.ts"] },
});
