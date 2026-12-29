import { defineConfig } from "vite";

// Ports of its own: Vite's usual ones belong to other projects on this PC, and a
// browser keeps an installed app apart from the others by its port.
export default defineConfig({
  server: { port: 5190, strictPort: true },
  preview: { port: 5191, strictPort: true },
  // The hand tracker loads the rest of itself as a module.
  worker: { format: "es" },
  optimizeDeps: { include: ["@mediapipe/tasks-vision"] },
});
