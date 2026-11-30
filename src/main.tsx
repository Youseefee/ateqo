import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { AteqoDataProvider } from "./context/AteqoDataContext";
import { applyThemeToDocument, getInitialTheme } from "./hooks/useTheme";
import App from "./App";

applyThemeToDocument(getInitialTheme());

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal in dev or unsupported contexts
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AteqoDataProvider>
      <App />
    </AteqoDataProvider>
  </StrictMode>
);
