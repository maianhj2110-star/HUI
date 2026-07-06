import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // @stellar/stellar-sdk expects a Node-ish `global`; map it to the browser.
  define: { global: "globalThis" },
});
