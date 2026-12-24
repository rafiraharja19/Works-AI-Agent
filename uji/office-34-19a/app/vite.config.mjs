import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({ base: "./", plugins: [react()], worker: { format: "es" }, build: { outDir: "../out/dist", emptyOutDir: true, sourcemap: false, manifest: true } });
