import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

// SPA statis: tidak ada server Node. Data lewat backend FastAPI lokal (lihat src/lib/api.ts).
export default defineConfig({
  // Electron memuat dari file build / app://works; path relatif agar aset tidak bergantung pada root server.
  base: "./",
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // 5173 = origin yang diizinkan backend (services/agent/config.py).
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  build: { outDir: "dist", sourcemap: false },
});
