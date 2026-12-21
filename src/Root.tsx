import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { App as AntApp, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

import Huawei2FitApp from "./App";
import {
  applyThemeToDocument,
  readThemeMode,
  THEME_STORAGE_KEY,
} from "./lib/theme";
import { ThemeModeContext } from "./theme-context";
import { buildTheme } from "./theme";
import type { ThemeMode } from "./types";

export default function Root() {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode);
  const theme = useMemo(() => buildTheme(mode), [mode]);

  useLayoutEffect(() => {
    applyThemeToDocument(mode);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // The visual theme still works for the current session.
    }
    if (isTauri()) {
      void getCurrentWindow().setTheme(mode).catch(() => undefined);
    }
  }, [mode]);

  const toggle = useCallback(() => {
    setMode((current) => (current === "dark" ? "light" : "dark"));
  }, []);

  const contextValue = useMemo(() => ({ mode, toggle }), [mode, toggle]);

  return (
    <ThemeModeContext.Provider value={contextValue}>
      <ConfigProvider
        locale={zhCN}
        theme={theme}
        button={{ autoInsertSpace: false }}
      >
        <AntApp message={{ top: 86 }}>
          <Huawei2FitApp />
        </AntApp>
      </ConfigProvider>
    </ThemeModeContext.Provider>
  );
}
