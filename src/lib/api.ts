import { invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

import type {
  ActivityDetail,
  ConvertReport,
  ImportReport,
} from "../types";
import {
  demoConvert,
  demoDetail,
  demoImport,
  demoSummaries,
} from "./demo";

export function inTauri(): boolean {
  return isTauri();
}

export function previewEnabled(): boolean {
  return import.meta.env.DEV && !isTauri();
}

export async function pickJsonFiles(): Promise<string[]> {
  if (previewEnabled()) return ["/demo/HUAWEI_HEALTH"];
  const selected = await open({
    title: "选择华为运动 JSON 文件",
    multiple: true,
    directory: false,
    filters: [{ name: "JSON 文件", extensions: ["json"] }],
  });
  if (selected === null) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickJsonFolder(): Promise<string | null> {
  if (previewEnabled()) return "/demo/HUAWEI_HEALTH";
  const selected = await open({
    title: "选择解压后的运动数据文件夹",
    multiple: false,
    directory: true,
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickOutputFolder(): Promise<string | null> {
  if (previewEnabled()) return "/Users/demo/Downloads/Huawei2Fit";
  const selected = await open({
    title: "选择 FIT 输出文件夹",
    multiple: false,
    directory: true,
  });
  return typeof selected === "string" ? selected : null;
}

export function importSources(paths: string[]): Promise<ImportReport> {
  if (previewEnabled()) {
    return new Promise((resolve) => {
      window.setTimeout(() => {
        const summaries = demoSummaries();
        const report = demoImport();
        resolve({
          ...report,
          added: summaries.length,
          replaced: 0,
        });
      }, 380);
    });
  }
  return invoke<ImportReport>("import_sources", { paths });
}

export function fetchActivityDetail(id: string): Promise<ActivityDetail> {
  if (previewEnabled()) {
    const detail = demoDetail(id);
    return detail
      ? Promise.resolve(detail)
      : Promise.reject(new Error("示例活动不存在"));
  }
  return invoke<ActivityDetail>("get_activity_detail", { id });
}

export function convertActivities(
  ids: string[],
  outputDir: string,
): Promise<ConvertReport> {
  if (previewEnabled()) {
    return new Promise((resolve) => {
      window.setTimeout(() => resolve(demoConvert(ids, outputDir)), 650);
    });
  }
  return invoke<ConvertReport>("convert_activities", { ids, outputDir });
}

export function revealPath(path: string): Promise<void> {
  if (previewEnabled()) return Promise.resolve();
  return invoke<void>("reveal_path", { path });
}
