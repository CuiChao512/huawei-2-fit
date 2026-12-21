import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ThemeModeContext } from "../theme-context";
import { ThemeSwitch } from "./ThemeSwitch";

describe("ThemeSwitch", () => {
  it("exposes its state and calls toggle when clicked", async () => {
    const user = userEvent.setup();
    const toggle = vi.fn();
    const { rerender } = render(
      <ThemeModeContext.Provider value={{ mode: "light", toggle }}>
        <ThemeSwitch />
      </ThemeModeContext.Provider>,
    );

    const control = screen.getByRole("switch", { name: "深色模式" });
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(control).toHaveAttribute("title", "切换到深色模式");

    await user.click(control);
    expect(toggle).toHaveBeenCalledTimes(1);

    rerender(
      <ThemeModeContext.Provider value={{ mode: "dark", toggle }}>
        <ThemeSwitch />
      </ThemeModeContext.Provider>,
    );
    expect(control).toHaveAttribute("aria-checked", "true");
    expect(control).toHaveAttribute("title", "切换到浅色模式");
  });
});
