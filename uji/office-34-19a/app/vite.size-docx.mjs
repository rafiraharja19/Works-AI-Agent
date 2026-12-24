import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({ root: "size-docx", base: "./", plugins: [react()], worker: { format: "es" }, build: { outDir: "../../out/size-docx", emptyOutDir: true, rolldownOptions: { external: [/^react($|\/)/, /^react-dom($|\/)/] } } });
