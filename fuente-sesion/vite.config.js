import { defineConfig } from "vite";
// Un solo archivo clásico (IIFE) que deja window.FPSesion; el service worker lo guarda para abrir sin señal.
export default defineConfig({
  build: { outDir: "..", emptyOutDir: false, minify: true, lib: { entry: "src/sesion.js", name: "FPSesion", formats: ["iife"], fileName: () => "sesion.js" } },
});
