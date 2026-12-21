import { Moon, Sun } from "lucide-react";

import { useThemeMode } from "../theme-context";

export function ThemeSwitch() {
  const { mode, toggle } = useThemeMode();
  const dark = mode === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="深色模式"
      title={dark ? "切换到浅色模式" : "切换到深色模式"}
      className="theme-switch"
      onClick={toggle}
    >
      <span className="theme-switch-icon theme-switch-sun" aria-hidden="true">
        <Sun size={14} />
      </span>
      <span className="theme-switch-icon theme-switch-moon" aria-hidden="true">
        <Moon size={13} />
      </span>
      <span className="theme-switch-thumb" aria-hidden="true" />
    </button>
  );
}
