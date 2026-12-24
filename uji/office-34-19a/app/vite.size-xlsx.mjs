import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({ root: "size-xlsx", base: "./", plugins: [react()], worker: { format: "es" }, build: { outDir: "../../out/size-xlsx", emptyOutDir: true, rolldownOptions: { external: [/^react($|\/)/, /^react-dom($|\/)/] } } });
