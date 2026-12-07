import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { registerSW } from "virtual:pwa-register";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

/* Offline-first: the worker caches the shell and the sql.js WASM, so the ledger
   opens with no signal. `prompt` (not autoUpdate) because swapping the app out
   from under an operator mid-shift is worse than a stale chunk for one session. */
registerSW({
  immediate: true,
  onNeedRefresh() {
    window.dispatchEvent(new CustomEvent("leakage-shield:update-ready"));
  },
});
