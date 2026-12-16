/// <reference types="vitest/config" />
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

// SPA statis: tidak ada server Node. Data lewat backend FastAPI lokal (lihat src/lib/api.ts).
export default defineConfig({
  // Electron memuat dari file build / app://works; path relatif agar aset tidak bergantung pada root server.
  base: "./",
  plugins: [// Vitest memuat komponen rute secara eager: dengan code splitting, render pertama menunggu import dinamis chat.tsx (~5 dtk, belasan dtk di runner padat) di dalam tes (T-12).
    tanstackRouter({ target: "react", autoCodeSplitting: !process.env["VITEST"] }), react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // 5173 = origin yang diizinkan backend (services/agent/config.py).
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  build: { outDir: "dist", sourcemap: false },
  // Runner CI satu mesin dengan pekerjaan lain (build, suite backend): tes yang memulai eslint atau memindai ratusan berkas pernah lewat 5 dtk (bawaan) dan gagal tanpa ada kode yang salah.
  test: { testTimeout: 30_000, hookTimeout: 30_000, setupFiles: ["./src/test/setup.ts"] },
});
