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

// SPA statis: tidak ada server Node. Data lewat backend FastAPI lokal (lihat src/lib/api.ts).
export default defineConfig({
  // Electron memuat dari file build / app://works; path relatif agar aset tidak bergantung pada root server.
  base: "./",
  plugins: [pyodideCors(), tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // 5173 = origin yang diizinkan backend (services/agent/config.py).
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  build: { outDir: "dist", sourcemap: false },
});
