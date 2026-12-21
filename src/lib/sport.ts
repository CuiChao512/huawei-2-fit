import type { SportKey, ThemeMode } from "../types";

export type SportFilter = "all" | SportKey;

export const SPORT_FILTERS: Array<{ key: SportFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "running", label: "跑步" },
  { key: "cycling", label: "骑行" },
  { key: "swimming", label: "游泳" },
  { key: "walking", label: "步行" },
  { key: "hiking", label: "徒步" },
  { key: "fitness", label: "健身" },
  { key: "other", label: "其他" },
];

export interface SportTheme {
  color: string;
  soft: string;
  gradient: string;
  filterLabel: string;
}

const LIGHT_THEMES: Record<SportKey, SportTheme> = {
  running: {
    color: "#ff5a30",
    soft: "#ffe8df",
    gradient: "linear-gradient(135deg, #ff7d52, #f14319)",
    filterLabel: "跑步",
  },
  cycling: {
    color: "#325ef6",
    soft: "#e4e9ff",
    gradient: "linear-gradient(135deg, #5a7dff, #2347dd)",
    filterLabel: "骑行",
  },
  walking: {
    color: "#0d9a7b",
    soft: "#dcf5ee",
    gradient: "linear-gradient(135deg, #34c3a2, #087f68)",
    filterLabel: "步行",
  },
  hiking: {
    color: "#a36b16",
    soft: "#f7edd8",
    gradient: "linear-gradient(135deg, #d9a23c, #8b5a0c)",
    filterLabel: "徒步",
  },
  swimming: {
    color: "#1687c7",
    soft: "#dcf0fb",
    gradient: "linear-gradient(135deg, #42b4ed, #0c72b4)",
    filterLabel: "游泳",
  },
  fitness: {
    color: "#7a5ce6",
    soft: "#ebe5ff",
    gradient: "linear-gradient(135deg, #9b84ff, #6244ce)",
    filterLabel: "健身",
  },
  other: {
    color: "#6f7771",
    soft: "#eceeea",
    gradient: "linear-gradient(135deg, #929a94, #555e58)",
    filterLabel: "其他",
  },
};

const DARK_THEMES: Record<SportKey, SportTheme> = {
  running: {
    color: "#ff7a56",
    soft: "rgba(255, 122, 86, 0.16)",
    gradient: "linear-gradient(135deg, #ff8c63, #ed552d)",
    filterLabel: "跑步",
  },
  cycling: {
    color: "#86a2ff",
    soft: "rgba(126, 155, 255, 0.16)",
    gradient: "linear-gradient(135deg, #7997ff, #3f5ee8)",
    filterLabel: "骑行",
  },
  walking: {
    color: "#4bd1b1",
    soft: "rgba(75, 209, 177, 0.15)",
    gradient: "linear-gradient(135deg, #4fcdb2, #138b73)",
    filterLabel: "步行",
  },
  hiking: {
    color: "#e2b15c",
    soft: "rgba(226, 177, 92, 0.15)",
    gradient: "linear-gradient(135deg, #d9a84e, #8f661e)",
    filterLabel: "徒步",
  },
  swimming: {
    color: "#5fc0ef",
    soft: "rgba(95, 192, 239, 0.15)",
    gradient: "linear-gradient(135deg, #59b9ea, #1679b6)",
    filterLabel: "游泳",
  },
  fitness: {
    color: "#b09aff",
    soft: "rgba(176, 154, 255, 0.16)",
    gradient: "linear-gradient(135deg, #a78fff, #6a50d6)",
    filterLabel: "健身",
  },
  other: {
    color: "#a9b4ac",
    soft: "rgba(169, 180, 172, 0.13)",
    gradient: "linear-gradient(135deg, #8e9b92, #55615a)",
    filterLabel: "其他",
  },
};

export function getSportTheme(
  key: SportKey,
  mode: ThemeMode = "light",
): SportTheme {
  const themes = mode === "dark" ? DARK_THEMES : LIGHT_THEMES;
  return themes[key] ?? themes.other;
}

export function sportFilterLabel(key: SportFilter): string {
  return SPORT_FILTERS.find((filter) => filter.key === key)?.label ?? "其他";
}

export function isFootSport(key: SportKey): boolean {
  return key === "running" || key === "walking" || key === "hiking";
}

export function cadenceUnit(key: SportKey): string {
  return isFootSport(key) ? "步/分" : "rpm";
}

export function cadenceLabel(key: SportKey): string {
  return isFootSport(key) ? "步频" : "踏频";
}

export function paceUnit(key: SportKey): string {
  return key === "swimming" ? "/100m" : "/km";
}

export function paceDistance(key: SportKey): number {
  return key === "swimming" ? 100 : 1000;
}
