import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import Root from "./Root";
import { applyThemeToDocument, readThemeMode } from "./lib/theme";
import "./styles/global.css";

applyThemeToDocument(readThemeMode());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
