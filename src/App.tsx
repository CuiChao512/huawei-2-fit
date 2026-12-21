import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as AntApp, Button, Dropdown } from "antd";
import type { MenuProps } from "antd";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ChevronDown,
  FileDown,
  FileUp,
  FolderOpen,
  LoaderCircle,
  ShieldCheck,
  Upload,
} from "lucide-react";

import { ActivityDetailPane } from "./components/ActivityDetailPane";
import { ActivityLibrary } from "./components/ActivityLibrary";
import { ConvertModal } from "./components/ConvertModal";
import { DropOverlay } from "./components/DropOverlay";
import { EmptyState } from "./components/EmptyState";
import { ImportDrawer } from "./components/ImportDrawer";
import { ThemeSwitch } from "./components/ThemeSwitch";
import * as api from "./lib/api";
import { errorMessage } from "./lib/errors";
import {
  formatDistanceAuto,
  formatLocalDate,
  formatLocalDateTime,
  formatLocalShortDate,
  formatLocalTime,
  formatSearchDate,
} from "./lib/format";
import type { SportFilter } from "./lib/sport";
import type {
  ActivityDetail,
  ActivitySummary,
  ConvertItem,
  ConvertProgress,
  ConvertReport,
  ImportIssue,
  ImportProgress,
  ImportSummary,
} from "./types";

const OUTPUT_DIRECTORY_KEY = "huawei2fit.outputDirectory";

type BusyJob = "import" | "convert" | null;

function readStoredOutputDirectory(): string {
  try {
    return window.localStorage.getItem(OUTPUT_DIRECTORY_KEY) ?? "";
  } catch {
    return "";
  }
}

function ImportJobToast({ progress }: { progress: ImportProgress | null }) {
  const total = progress?.total ?? 0;
  const done = progress?.done ?? 0;
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const title =
    progress && total > 0
      ? `${progress.phase} ${done} / ${total}`
      : "正在扫描文件";
  const detail =
    progress?.current ??
    (progress && progress.activitiesFound > 0
      ? `已发现 ${progress.activitiesFound} 条运动`
      : "正在寻找可识别的运动 JSON…");
  return (
    <div className="job-toast" role="status" aria-live="polite">
      <span className="job-spinner">
        <LoaderCircle size={20} className="spin" />
      </span>
      <div className="job-copy">
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <div className={`job-bar ${total === 0 ? "is-indeterminate" : ""}`}>
        <div style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export default function Huawei2FitApp() {
  const { message } = AntApp.useApp();
  const [activities, setActivities] = useState<ActivitySummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [sportFilter, setSportFilter] = useState<SportFilter>("all");
  const [detailCache, setDetailCache] = useState<Record<string, ActivityDetail>>({});
  const [detailError, setDetailError] = useState<Record<string, string>>({});
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const [libraryEpoch, setLibraryEpoch] = useState(0);
  const [job, setJob] = useState<BusyJob>(null);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [convertProgress, setConvertProgress] = useState<ConvertProgress | null>(null);
  const [conversionResults, setConversionResults] = useState<Record<string, ConvertItem>>({});
  const [convertOpen, setConvertOpen] = useState(false);
  const [outputDir, setOutputDir] = useState(readStoredOutputDirectory);
  const [reportOpen, setReportOpen] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const jobRef = useRef<BusyJob>(null);
  const importPathsRef = useRef<(paths: string[]) => Promise<void>>(async () => {});

  useEffect(() => {
    if (!api.inTauri()) return;
    let disposed = false;
    let stopImport: (() => void) | undefined;
    let stopConvert: (() => void) | undefined;
    void (async () => {
      try {
        const importListener = await listen<ImportProgress>(
          "import-progress",
          (event) => setImportProgress(event.payload),
        );
        const convertListener = await listen<ConvertProgress>(
          "convert-progress",
          (event) => setConvertProgress(event.payload),
        );
        if (disposed) {
          importListener();
          convertListener();
          return;
        }
        stopImport = importListener;
        stopConvert = convertListener;
      } catch (listenerError) {
        console.error("无法监听任务进度", listenerError);
      }
    })();
    return () => {
      disposed = true;
      stopImport?.();
      stopConvert?.();
    };
  }, []);

  const importPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0 || jobRef.current !== null) return;
      jobRef.current = "import";
      setJob("import");
      setImportProgress(null);
      try {
        const report = await api.importSources(paths);
        setActivities(report.activities);
        setLibraryEpoch((value) => value + 1);
        setDetailCache({});
        setDetailError({});
        setIssues(report.issues);
        setImportSummary({
          added: report.added,
          replaced: report.replaced,
          filesScanned: report.filesScanned,
          filesIgnored: report.filesIgnored,
          issueCount: report.issues.length,
        });
        setSelectedIds((previous) => {
          const existing = new Set(report.activities.map((activity) => activity.id));
          const next = new Set([...previous].filter((id) => existing.has(id)));
          return next.size === previous.size ? previous : next;
        });
        setActiveId((previous) =>
          previous && report.activities.some((activity) => activity.id === previous)
            ? previous
            : (report.activities[0]?.id ?? null),
        );
        if (report.replaced > 0) {
          setConversionResults({});
        }
        if (report.issues.length > 0) {
          setReportOpen(true);
        }
        const loaded = report.added + report.replaced;
        if (loaded > 0) {
          message.success(
            `已载入 ${loaded} 条运动${report.replaced > 0 ? "，重复项已更新" : ""}`,
          );
        } else if (report.filesScanned === 0) {
          message.info("在所选位置没有找到 JSON 文件");
        } else if (report.issues.length === 0) {
          message.info("没有发现可识别的华为运动记录");
        }
      } catch (importError) {
        message.error(`导入失败：${errorMessage(importError)}`);
      } finally {
        jobRef.current = null;
        setJob(null);
        setImportProgress(null);
      }
    },
    [message],
  );

  useEffect(() => {
    importPathsRef.current = importPaths;
  }, [importPaths]);

  useEffect(() => {
    if (!api.inTauri()) return;
    let stop: (() => void) | undefined;
    let disposed = false;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragActive(true);
        } else if (payload.type === "leave") {
          setDragActive(false);
        } else if (payload.type === "drop") {
          setDragActive(false);
          if (payload.paths.length > 0) {
            void importPathsRef.current(payload.paths);
          }
        }
      })
      .then((unlisten) => {
        if (disposed) unlisten();
        else stop = unlisten;
      })
      .catch((listenerError) => {
        console.error("无法监听文件拖放", listenerError);
      });
    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  useEffect(() => {
    if (!activeId) return;
    if (detailCache[activeId]) return;
    let cancelled = false;
    setDetailError((previous) => {
      if (!(activeId in previous)) return previous;
      const next = { ...previous };
      delete next[activeId];
      return next;
    });
    setDetailLoadingId(activeId);
    api
      .fetchActivityDetail(activeId)
      .then((detail) => {
        if (cancelled) return;
        setDetailCache((previous) => ({ ...previous, [activeId]: detail }));
      })
      .catch((detailErrorValue) => {
        if (cancelled) return;
        setDetailError((previous) => ({
          ...previous,
          [activeId]: errorMessage(detailErrorValue),
        }));
      })
      .finally(() => {
        if (cancelled) return;
        setDetailLoadingId((current) => (current === activeId ? null : current));
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, detailCache, libraryEpoch, detailRetry]);

  const chooseAndImport = async (kind: "files" | "folder") => {
    if (jobRef.current !== null) return;
    try {
      if (kind === "files") {
        const paths = await api.pickJsonFiles();
        if (paths.length > 0) {
          await importPaths(paths);
        }
      } else {
        const folder = await api.pickJsonFolder();
        if (folder) {
          await importPaths([folder]);
        }
      }
    } catch (pickError) {
      message.error(`选择文件失败：${errorMessage(pickError)}`);
    }
  };

  const visibleActivities = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activities.filter((activity) => {
      if (sportFilter !== "all" && activity.sportKey !== sportFilter) return false;
      if (!query) return true;
      const haystack = [
        activity.sportName,
        activity.sourceName,
        formatLocalDate(activity.startMs, activity.utcOffsetMin),
        formatLocalDateTime(activity.startMs, activity.utcOffsetMin),
        formatLocalShortDate(activity.startMs, activity.utcOffsetMin),
        formatLocalTime(activity.startMs, activity.utcOffsetMin),
        formatSearchDate(activity.startMs, activity.utcOffsetMin),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [activities, search, sportFilter]);

  const filterCounts = useMemo(() => {
    const counts: Record<SportFilter, number> = {
      all: activities.length,
      running: 0,
      cycling: 0,
      swimming: 0,
      walking: 0,
      hiking: 0,
      fitness: 0,
      other: 0,
    };
    for (const activity of activities) {
      counts[activity.sportKey] = (counts[activity.sportKey] ?? 0) + 1;
    }
    return counts;
  }, [activities]);

  const totalDistance = useMemo(() => {
    let total = 0;
    let hasDistance = false;
    for (const activity of activities) {
      if (activity.distanceM !== null) {
        total += activity.distanceM;
        hasDistance = true;
      }
    }
    return hasDistance ? formatDistanceAuto(total).text : "—";
  }, [activities]);

  const activeSummary =
    activities.find((activity) => activity.id === activeId) ?? null;
  const activeDetail = activeId ? (detailCache[activeId] ?? null) : null;
  const activeDetailError = activeId ? (detailError[activeId] ?? null) : null;
  const activeDetailLoading = activeId !== null && detailLoadingId === activeId;
  const activeConversion = activeId ? conversionResults[activeId] : undefined;

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const selectVisible = (checked: boolean) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const activity of visibleActivities) {
        if (checked) next.add(activity.id);
        else next.delete(activity.id);
      }
      return next;
    });
  };

  const retryDetail = () => {
    setDetailRetry((value) => value + 1);
  };

  const runConversion = useCallback(
    async (ids: string[], directory: string): Promise<ConvertReport> => {
      if (jobRef.current !== null) {
        throw new Error("已有任务正在进行，请稍候再试");
      }
      jobRef.current = "convert";
      setJob("convert");
      setConvertProgress(null);
      try {
        const report = await api.convertActivities(ids, directory);
        setConversionResults((previous) => {
          const next = { ...previous };
          for (const item of report.items) {
            next[item.id] = item;
          }
          return next;
        });
        return report;
      } finally {
        jobRef.current = null;
        setJob(null);
        setConvertProgress(null);
      }
    },
    [],
  );

  const changeOutputDir = useCallback((directory: string) => {
    setOutputDir(directory);
    try {
      window.localStorage.setItem(OUTPUT_DIRECTORY_KEY, directory);
    } catch {
      // The directory still works for this session if storage is unavailable.
    }
  }, []);

  const reveal = useCallback(
    async (path: string) => {
      try {
        await api.revealPath(path);
      } catch (revealError) {
        message.error(errorMessage(revealError));
      }
    },
    [message],
  );

  const importMenu: MenuProps = {
    items: [
      {
        key: "files",
        icon: <FileUp size={16} />,
        label: "选择 JSON 文件",
      },
      {
        key: "folder",
        icon: <FolderOpen size={16} />,
        label: "选择文件夹（含子目录）",
      },
    ],
    onClick: ({ key }) => {
      void chooseAndImport(key === "files" ? "files" : "folder");
    },
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img src="/app-icon.png" className="brand-icon" alt="" />
          <div className="brand-copy">
            <span className="brand-name">Huawei2Fit</span>
            <span className="brand-sub">运动数据工作台</span>
          </div>
        </div>

        <div className="topbar-center">
          <span className="privacy-pill">
            <ShieldCheck size={14} />
            仅在本机处理健康数据
          </span>
        </div>

        <div className="topbar-actions">
          <ThemeSwitch />
          <Dropdown
            menu={importMenu}
            trigger={["click"]}
            disabled={job !== null}
            placement="bottomRight"
          >
            <Button
              className="btn-paper btn-header"
              icon={<Upload size={16} />}
              disabled={job !== null}
            >
              导入
              <ChevronDown size={14} className="btn-chevron" />
            </Button>
          </Dropdown>
          <Button
            type="primary"
            className="btn-ink btn-convert-header"
            icon={<FileDown size={16} />}
            onClick={() => setConvertOpen(true)}
            disabled={activities.length === 0 || job !== null}
          >
            转为 FIT
            <span className="convert-count">
              {selectedIds.size > 0 ? selectedIds.size : activities.length}
            </span>
          </Button>
        </div>
      </header>

      <div className="workspace">
        <ActivityLibrary
          activities={activities}
          visibleActivities={visibleActivities}
          activeId={activeId}
          selectedIds={selectedIds}
          search={search}
          sportFilter={sportFilter}
          filterCounts={filterCounts}
          conversionResults={conversionResults}
          totalDistance={totalDistance}
          hasImportReport={importSummary !== null}
          issueCount={issues.length}
          onSearchChange={setSearch}
          onSportFilterChange={setSportFilter}
          onActivate={setActiveId}
          onToggleSelect={toggleSelect}
          onSelectVisible={selectVisible}
          onClearSelection={() => setSelectedIds(new Set())}
          onOpenConvert={() => setConvertOpen(true)}
          onOpenReport={() => setReportOpen(true)}
          onResetFilters={() => {
            setSearch("");
            setSportFilter("all");
          }}
        />

        <main className="detail-pane">
          {activeSummary ? (
            <ActivityDetailPane
              key={`${activeSummary.id}-${libraryEpoch}`}
              summary={activeSummary}
              detail={activeDetail}
              loading={activeDetailLoading}
              error={activeDetailError}
              conversion={activeConversion}
              onRetry={retryDetail}
              onReveal={(path) => void reveal(path)}
            />
          ) : (
            <EmptyState
              busy={job !== null}
              onImportFiles={() => void chooseAndImport("files")}
              onImportFolder={() => void chooseAndImport("folder")}
            />
          )}
        </main>
      </div>

      <ConvertModal
        open={convertOpen}
        activities={activities}
        selectedIds={selectedIds}
        outputDir={outputDir}
        convertProgress={convertProgress}
        onOutputDirChange={changeOutputDir}
        onClose={() => setConvertOpen(false)}
        onRun={runConversion}
        onReveal={(path) => void reveal(path)}
      />

      <ImportDrawer
        open={reportOpen}
        summary={importSummary}
        issues={issues}
        onClose={() => setReportOpen(false)}
      />

      {dragActive && <DropOverlay />}
      {job === "import" && <ImportJobToast progress={importProgress} />}
    </div>
  );
}
