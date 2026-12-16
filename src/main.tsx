import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
// Icons are a free icon font (Bootstrap Icons, MIT), bundled with the app: no emoji, no hand-drawn SVGs.
import "bootstrap-icons/font/bootstrap-icons.min.css";
import "@fontsource/indie-flower/latin-400.css";
import "./styles.css";
import { startTheme } from "./theme.ts";

startTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
