import { useEffect, useMemo, useState } from "react";
import { Button, Modal, Segmented } from "antd";
import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleX,
  FileDown,
  FolderOpen,
  Info,
  LoaderCircle,
  RefreshCw,
  X,
} from "lucide-react";

import { pickOutputFolder } from "../lib/api";
import { errorMessage } from "../lib/errors";
import {
  formatLocalShortDate,
  formatLocalTime,
} from "../lib/format";
import type {
  ActivitySummary,
  ConvertItem,
  ConvertProgress,
  ConvertReport,
} from "../types";

type Phase = "setup" | "running" | "done";

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function ResultRow({
  item,
  onReveal,
}: {
  item: ConvertItem;
  onReveal: (path: string) => void;
}) {
  const dateText =
    item.startMs > 0
      ? `${formatLocalShortDate(item.startMs, item.utcOffsetMin)} ${formatLocalTime(item.startMs, item.utcOffsetMin)}`
      : "未知时间";
  return (
    <div className={`result-row ${item.success ? "is-success" : "is-failed"}`}>
      <span className="result-icon">
        {item.success ? <CircleCheck size={18} /> : <CircleX size={18} />}
      </span>
      <div className="result-copy">
        <strong>
          {item.sportName}
          <span>{dateText}</span>
        </strong>
        <p title={item.success ? (item.path ?? "") : (item.error ?? "")}>
          {item.success && item.path
            ? fileNameOf(item.path)
            : (item.error ?? "转换失败")}
        </p>
      </div>
      {item.success && item.path && (
        <button
          type="button"
          className="result-reveal"
          onClick={() => onReveal(item.path as string)}
          title="在文件夹中显示"
          aria-label="在文件夹中显示"
        >
          <FolderOpen size={15} />
        </button>
      )}
    </div>
  );
}

export function ConvertModal({
  open,
  activities,
  selectedIds,
  outputDir,
  convertProgress,
  onOutputDirChange,
  onClose,
  onRun,
  onReveal,
}: {
  open: boolean;
  activities: ActivitySummary[];
  selectedIds: Set<string>;
  outputDir: string;
  convertProgress: ConvertProgress | null;
  onOutputDirChange: (directory: string) => void;
  onClose: () => void;
  onRun: (ids: string[], outputDir: string) => Promise<ConvertReport>;
  onReveal: (path: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [scope, setScope] = useState<"selected" | "all">("all");
  const [report, setReport] = useState<ConvertReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allIds = useMemo(
    () => activities.map((activity) => activity.id),
    [activities],
  );
  const selectedActivityIds = useMemo(
    () => activities.filter((activity) => selectedIds.has(activity.id)).map((activity) => activity.id),
    [activities, selectedIds],
  );

  useEffect(() => {
    if (!open) return;
    setPhase("setup");
    setReport(null);
    setError(null);
    setScope(selectedActivityIds.length > 0 ? "selected" : "all");
  }, [open]);

  const targetIds = scope === "selected" ? selectedActivityIds : allIds;

  const handleClose = () => {
    if (phase === "running") return;
    onClose();
  };

  const chooseFolder = async () => {
    try {
      const directory = await pickOutputFolder();
      if (directory) {
        setError(null);
        onOutputDirChange(directory);
      }
    } catch (pickError) {
      setError(errorMessage(pickError));
    }
  };

  const start = async () => {
    if (targetIds.length === 0) {
      setError("当前范围里没有可转换的活动");
      return;
    }
    if (!outputDir.trim()) {
      setError("请先选择 FIT 输出文件夹");
      return;
    }
    setPhase("running");
    setError(null);
    setReport(null);
    try {
      const result = await onRun(targetIds, outputDir.trim());
      setReport(result);
      setPhase("done");
    } catch (runError) {
      setError(errorMessage(runError));
      setPhase("setup");
    }
  };

  const retryFailed = async () => {
    if (!report) return;
    const failedIds = report.items
      .filter((item) => !item.success)
      .map((item) => item.id);
    if (failedIds.length === 0) return;
    setPhase("running");
    setError(null);
    try {
      const next = await onRun(failedIds, report.outputDir);
      const updates = new Map(next.items.map((item) => [item.id, item]));
      setReport((previous) => {
        if (!previous) return next;
        const items = previous.items.map((item) => updates.get(item.id) ?? item);
        return {
          outputDir: next.outputDir,
          items,
          succeeded: items.filter((item) => item.success).length,
          failed: items.filter((item) => !item.success).length,
        };
      });
      setPhase("done");
    } catch (retryError) {
      setError(errorMessage(retryError));
      setPhase("done");
    }
  };

  const progressTotal = convertProgress?.total ?? targetIds.length;
  const progressDone = convertProgress?.done ?? 0;
  const percent =
    progressTotal > 0 ? Math.min(100, Math.round((progressDone / progressTotal) * 100)) : 0;
  const runningCount = targetIds.length;
  const heading =
    phase === "setup"
      ? "转换为 FIT"
      : phase === "running"
        ? "正在转换"
        : report && report.failed > 0
          ? "部分文件未转换"
          : "转换完成";
  const subheading =
    phase === "setup"
      ? "选择范围与输出位置，FIT 文件会保存在本机。"
      : phase === "running"
        ? "请保持应用开启，完成后会列出每一个文件。"
        : report
          ? `${report.succeeded} 个成功${report.failed > 0 ? ` · ${report.failed} 个失败` : ""}，文件已写入所选文件夹。`
          : "";

  return (
    <Modal
      open={open}
      onCancel={handleClose}
      footer={null}
      closable={false}
      centered
      width={660}
      mask={{ closable: phase !== "running" }}
      keyboard={phase !== "running"}
      className="convert-modal"
      destroyOnHidden
    >
      <div className="modal-inner">
        <div className="modal-head">
          <div className="modal-head-left">
            <span className={`modal-icon modal-icon-${phase}`}>
              {phase === "running" ? (
                <LoaderCircle size={22} className="spin" />
              ) : phase === "done" && report && report.failed === 0 ? (
                <CircleCheck size={22} />
              ) : phase === "done" ? (
                <CircleAlert size={22} />
              ) : (
                <FileDown size={22} />
              )}
            </span>
            <div>
              <div className="eyebrow-mini">EXPORT</div>
              <h3>{heading}</h3>
              <p>{subheading}</p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={handleClose}
            disabled={phase === "running"}
            aria-label="关闭转换窗口"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="modal-error" role="alert">
            <CircleAlert size={16} />
            <span>{error}</span>
          </div>
        )}

        {phase === "setup" && (
          <>
            <div className="modal-field">
              <span className="field-label">转换范围</span>
              <Segmented
                block
                className="scope-segmented"
                value={scope}
                onChange={(value) => setScope(value as "selected" | "all")}
                options={[
                  {
                    label: `已选 ${selectedActivityIds.length} 项`,
                    value: "selected",
                    disabled: selectedActivityIds.length === 0,
                  },
                  { label: `全部 ${allIds.length} 项`, value: "all" },
                ]}
              />
            </div>

            <div className="modal-field">
              <span className="field-label">输出文件夹</span>
              <button
                type="button"
                className={`folder-picker ${outputDir ? "has-path" : ""}`}
                onClick={chooseFolder}
                title={outputDir || undefined}
              >
                <span className="folder-picker-icon">
                  <FolderOpen size={19} />
                </span>
                <span className="folder-picker-copy">
                  <strong>{outputDir || "选择保存 FIT 的位置"}</strong>
                  <small>
                    {outputDir ? "点击更改文件夹" : "需要选择一个有写入权限的文件夹"}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            </div>

            <div className="modal-note">
              <Info size={15} />
              <p>
                将生成 {runningCount} 个单圈 FIT 文件。文件名由开始时间、运动类型和短标识组成；
                同名 FIT 文件会被覆盖。
              </p>
            </div>

            <div className="modal-actions">
              <Button className="btn-ghost" onClick={handleClose}>
                取消
              </Button>
              <Button
                type="primary"
                className="btn-ink"
                icon={<FileDown size={16} />}
                onClick={start}
                disabled={runningCount === 0}
              >
                转换 {runningCount} 项
              </Button>
            </div>
          </>
        )}

        {phase === "running" && (
          <>
            <div className="progress-panel" aria-live="polite">
              <div className="progress-head">
                <span>正在写入 FIT</span>
                <strong>
                  {progressDone} / {progressTotal}
                </strong>
              </div>
              <div
                className={`progress-track ${progressTotal === 0 ? "is-indeterminate" : ""}`}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={progressTotal}
                aria-valuenow={progressDone}
              >
                <div className="progress-fill" style={{ width: `${percent}%` }} />
              </div>
              <div className="progress-current">
                {convertProgress?.current ?? "准备转换…"}
              </div>
            </div>
            <div className="modal-note modal-note-quiet">
              <LoaderCircle size={15} className="spin" />
              <p>每个活动会单独编码并写入文件，单个文件失败不会中断其他任务。</p>
            </div>
          </>
        )}

        {phase === "done" && report && (
          <>
            <div className="result-summary">
              <div>
                <span>成功</span>
                <strong>{report.succeeded}</strong>
              </div>
              <div>
                <span>失败</span>
                <strong>{report.failed}</strong>
              </div>
              <div className="result-summary-path" title={report.outputDir}>
                <span>输出文件夹</span>
                <strong>{report.outputDir}</strong>
              </div>
            </div>
            <div className="result-list" role="list" aria-label="转换结果">
              {report.items.map((item) => (
                <ResultRow item={item} key={item.id} onReveal={onReveal} />
              ))}
            </div>
            <div className="modal-actions modal-actions-done">
              <Button
                className="btn-ghost"
                icon={<FolderOpen size={16} />}
                onClick={() => onReveal(report.outputDir)}
              >
                在文件夹中显示
              </Button>
              <div className="modal-actions-right">
                {report.failed > 0 && (
                  <Button
                    className="btn-ghost"
                    icon={<RefreshCw size={15} />}
                    onClick={retryFailed}
                  >
                    重试失败项
                  </Button>
                )}
                <Button
                  type="primary"
                  className="btn-ink"
                  onClick={handleClose}
                >
                  完成
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
