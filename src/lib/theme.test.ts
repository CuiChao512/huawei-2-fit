import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  applyThemeToDocument,
  readThemeMode,
  THEME_STORAGE_KEY,
} from "./theme";

function systemPrefersDark(matches: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

describe("theme mode persistence", () => {
  let store: Record<string, string>;

  beforeEach(() => {
    store = {};
    const memoryStorage = {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = String(value);
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        store = {};
      },
      key: (index: number) => Object.keys(store)[index] ?? null,
      get length() {
        return Object.keys(store).length;
      },
    } as Storage;
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: memoryStorage,
    });
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.style.colorScheme = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelector('meta[name="theme-color"]')?.remove();
  });

  it("uses a stored preference over the system preference", () => {
    systemPrefersDark(true);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    expect(readThemeMode()).toBe("light");

    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(readThemeMode()).toBe("dark");
  });

  it("falls back to the system preference without a stored value", () => {
    systemPrefersDark(true);
    expect(readThemeMode()).toBe("dark");
    systemPrefersDark(false);
    expect(readThemeMode()).toBe("light");
  });

  it("ignores unknown stored values", () => {
    systemPrefersDark(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "sepia");
    expect(readThemeMode()).toBe("light");
  });

  it("applies the mode to the document and theme-color meta", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);

    applyThemeToDocument("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(meta.content).toBe("#0e1411");

    applyThemeToDocument("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(meta.content).toBe("#f2f1eb");
  });
});
