import { theme as antdTheme, type ThemeConfig } from "antd";

import type { ThemeMode } from "./types";

const fontFamily = [
  "-apple-system",
  "BlinkMacSystemFont",
  '"SF Pro Text"',
  '"PingFang SC"',
  '"Hiragino Sans GB"',
  '"Microsoft YaHei"',
  '"Noto Sans SC"',
  "sans-serif",
].join(", ");

const sharedTokens = {
  borderRadius: 14,
  borderRadiusLG: 20,
  controlHeight: 40,
  fontFamily,
  fontSize: 14,
};

const lightTokens = {
  colorPrimary: "#ff5a30",
  colorInfo: "#325ef6",
  colorSuccess: "#0d9a7b",
  colorWarning: "#d49017",
  colorError: "#d7432b",
  colorText: "#171c19",
  colorTextSecondary: "#5c645e",
  colorTextTertiary: "#8a9089",
  colorBorder: "#deded4",
  colorBorderSecondary: "#ecece5",
  colorBgContainer: "#ffffff",
  colorBgElevated: "#fffefa",
  colorBgLayout: "#f2f1eb",
  boxShadowSecondary: "0 18px 55px rgba(24, 30, 26, 0.14)",
};

const darkTokens = {
  colorPrimary: "#ff7750",
  colorInfo: "#7f9dff",
  colorSuccess: "#42cfad",
  colorWarning: "#e6b256",
  colorError: "#ff7d66",
  colorText: "#f3f1e7",
  colorTextSecondary: "#b3bdb5",
  colorTextTertiary: "#88958c",
  colorBorder: "#39473f",
  colorBorderSecondary: "#2b352f",
  colorBgContainer: "#1c2520",
  colorBgElevated: "#1f2923",
  colorBgLayout: "#0e1411",
  boxShadowSecondary: "0 22px 60px rgba(0, 0, 0, 0.45)",
};

const sharedComponents = {
  Button: {
    borderRadius: 999,
    controlHeight: 42,
    paddingInline: 18,
    fontWeight: 600,
    primaryShadow: "none",
    defaultShadow: "none",
  },
  Checkbox: {
    borderRadiusSM: 5,
  },
  Segmented: {
    borderRadius: 12,
    borderRadiusSM: 10,
  },
  Modal: {
    borderRadiusLG: 26,
  },
  Tooltip: {
    borderRadius: 8,
  },
};

const lightComponents = {
  ...sharedComponents,
  Input: {
    activeBorderColor: "#171c19",
    hoverBorderColor: "#b9bcb4",
    activeShadow: "0 0 0 3px rgba(23, 28, 25, 0.07)",
    paddingInline: 14,
  },
  Checkbox: {
    ...sharedComponents.Checkbox,
    colorPrimary: "#ff5a30",
    colorPrimaryHover: "#ff7a52",
  },
  Segmented: {
    ...sharedComponents.Segmented,
    trackBg: "#f0f0e9",
    itemSelectedBg: "#171c19",
    itemSelectedColor: "#fffdf7",
    itemColor: "#5c645e",
    itemHoverColor: "#171c19",
  },
  Modal: {
    ...sharedComponents.Modal,
    contentBg: "#fffefb",
    boxShadow: "0 30px 90px rgba(22, 27, 24, 0.24)",
  },
  Drawer: {
    colorBgElevated: "#fffefb",
  },
  Tooltip: {
    ...sharedComponents.Tooltip,
    colorBgSpotlight: "#171c19",
  },
};

const darkComponents = {
  ...sharedComponents,
  Input: {
    activeBorderColor: "#f3f1e7",
    hoverBorderColor: "#56645b",
    activeShadow: "0 0 0 3px rgba(255, 255, 255, 0.08)",
    paddingInline: 14,
  },
  Checkbox: {
    ...sharedComponents.Checkbox,
    colorPrimary: "#ff7750",
    colorPrimaryHover: "#ff9069",
  },
  Segmented: {
    ...sharedComponents.Segmented,
    trackBg: "#222c26",
    itemSelectedBg: "#f3f1e7",
    itemSelectedColor: "#171c19",
    itemColor: "#8e9a91",
    itemHoverColor: "#f3f1e7",
  },
  Modal: {
    ...sharedComponents.Modal,
    contentBg: "#1c2520",
    boxShadow: "0 30px 90px rgba(0, 0, 0, 0.5)",
  },
  Drawer: {
    colorBgElevated: "#1c2520",
  },
  Tooltip: {
    ...sharedComponents.Tooltip,
    colorBgSpotlight: "#f3f1e7",
  },
};

export function buildTheme(mode: ThemeMode): ThemeConfig {
  const dark = mode === "dark";
  return {
    algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      ...sharedTokens,
      ...(dark ? darkTokens : lightTokens),
    },
    components: dark ? darkComponents : lightComponents,
  };
}
