import type { CSSProperties } from "react";
import { useMemo } from "react";
import {
  Check,
  CircleAlert,
  FolderOpen,
  HeartPulse,
  Info,
  MapPin,
  RefreshCw,
  Route,
  Timer,
  TriangleAlert,
} from "lucide-react";

import {
  buildActivityInsights,
  type StatTile,
} from "../lib/activity";
import {
  formatDistanceAuto,
  formatDuration,
  formatDurationValue,
  formatLocalDateTime,
  formatLocalTime,
  formatNumber,
} from "../lib/format";
import { getSportTheme } from "../lib/sport";
import { useThemeMode } from "../theme-context";
import type {
  ActivityDetail,
  ActivitySummary,
  ConvertItem,
} from "../types";
import { ActivitySupplements } from "./ActivitySupplements";
import { MetricChart } from "./MetricChart";
import { RoutePlot } from "./RoutePlot";
import { SportGlyph } from "./SportGlyph";

function offsetLabel(offsetMin: number): string {
  const sign = offsetMin >= 0 ? "+" : "-";
  const total = Math.abs(offsetMin);
  const hours = String(Math.floor(total / 60)).padStart(2, "0");
  const minutes = String(total % 60).padStart(2, "0");
  return `UTC${sign}${hours}:${minutes}`;
}

function sourceFormatLabel(format: string): string {
  if (format === "attribute") return "旧版 attribute";
  if (format === "detailData") return "detailData · 2026 格式";
  return format;
}

function StatCard({ tile }: { tile: StatTile }) {
  return (
    <div className={`stat-tile stat-${tile.key}`}>
      <span className="stat-label">{tile.label}</span>
      <div className="stat-value">
        {tile.value}
        {tile.unit && <span className="stat-unit">{tile.unit}</span>}
      </div>
      <span className="stat-sub">{tile.sub}</span>
    </div>
  );
}

function LoadingBlocks() {
  return (
    <div className="detail-loading" aria-label="正在载入运动详情">
      <div className="skeleton-row">
        {[0, 1, 2, 3].map((item) => (
          <div className="skeleton-card" key={item} />
        ))}
      </div>
      <div className="skeleton-bento">
        <div className="skeleton-card skeleton-tall" />
        <div className="skeleton-card skeleton-tall" />
      </div>
    </div>
  );
}

export function ActivityDetailPane({
  summary,
  detail,
  loading,
  error,
  conversion,
  onRetry,
  onReveal,
}: {
  summary: ActivitySummary;
  detail: ActivityDetail | null;
  loading: boolean;
  error: string | null;
  conversion: ConvertItem | undefined;
  onRetry: () => void;
  onReveal: (path: string) => void;
}) {
  const { mode } = useThemeMode();
  const theme = getSportTheme(summary.sportKey, mode);
  const insights = useMemo(
    () => (detail ? buildActivityInsights(detail, mode) : null),
    [detail, mode],
  );
  const duration = formatDurationValue(summary.durationMs);
  const distance = formatDistanceAuto(summary.distanceM);
  const calories =
    summary.caloriesKcal === null
      ? null
      : Math.round(summary.caloriesKcal);
  const status = conversion?.success
    ? "converted"
    : conversion && !conversion.success
      ? "failed"
      : summary.convertError
        ? "blocked"
        : "ready";

  const heroStyle = {
    "--sport-color": theme.color,
    "--sport-soft": theme.soft,
  } as CSSProperties;

  return (
    <div className="detail-scroll">
      <div className="detail-content" style={heroStyle}>
        <section className="hero-card">
          <div className="hero-watermark">
            <SportGlyph sportKey={summary.sportKey} size={310} strokeWidth={0.55} />
          </div>
          <div className="hero-orbit hero-orbit-one" />
          <div className="hero-orbit hero-orbit-two" />

          <div className="hero-top">
            <div className="hero-identity">
              <div className="hero-sport-icon" style={{ background: theme.gradient }}>
                <SportGlyph sportKey={summary.sportKey} size={27} strokeWidth={2.1} />
              </div>
              <div>
                <h1>{summary.sportName}</h1>
                <p className="hero-date">
                  {formatLocalDateTime(summary.startMs, summary.utcOffsetMin)}
                  <span className="hero-dot-separator" />
                  {summary.sourceName}
                </p>
              </div>
            </div>
            <div className="hero-top-actions">
              <div className={`status-pill status-${status}`}>
                {status === "converted" && <Check size={13} />}
                {status === "converted"
                  ? "已转换"
                  : status === "failed"
                    ? "转换失败"
                    : status === "blocked"
                      ? "无法转换"
                      : "可以转换"}
              </div>
              {conversion?.success && conversion.path && (
                <button
                  type="button"
                  className="hero-icon-button"
                  onClick={() => onReveal(conversion.path as string)}
                  title="在文件夹中显示 FIT"
                  aria-label="在文件夹中显示 FIT"
                >
                  <FolderOpen size={16} />
                </button>
              )}
            </div>
          </div>

          <div className="hero-numbers">
            <div className="hero-duration">
              <span className="hero-label">运动时长</span>
              <div className="hero-duration-value">
                {summary.durationEstimated && <span className="hero-approx">≈</span>}
                {duration.value}
              </div>
              <span className="hero-caption">
                {summary.hasGps ? "含轨迹记录" : "无 GPS 轨迹"}
              </span>
            </div>
            <div className="hero-side-stat">
              <span className="hero-label">距离</span>
              <div>
                {summary.distanceEstimated && <span className="hero-approx">≈</span>}
                {distance.value}
                {distance.unit && <small>{distance.unit}</small>}
              </div>
            </div>
            <div className="hero-side-stat">
              <span className="hero-label">热量</span>
              <div>
                {calories === null ? "—" : formatNumber(calories, 0)}
                {calories !== null && <small>kcal</small>}
              </div>
            </div>
            <div className="hero-side-stat hero-sample-stat">
              <span className="hero-label">采样点</span>
              <div>
                {summary.sampleCount}
                <small>条</small>
              </div>
            </div>
          </div>

        </section>

        {!detail && !error && (
          <>
            {loading && <LoadingBlocks />}
            {!loading && (
              <div className="detail-message">
                <Route size={22} />
                <p>正在准备这条活动的详情…</p>
              </div>
            )}
          </>
        )}

        {error && (
          <div className="detail-message detail-error">
            <CircleAlert size={22} />
            <div>
              <strong>无法载入活动详情</strong>
              <p>{error}</p>
            </div>
            <button type="button" className="text-button" onClick={onRetry}>
              <RefreshCw size={14} />
              重试
            </button>
          </div>
        )}

        {detail && insights && (
          <>
            {insights.tiles.length > 0 && (
              <div className="stat-grid">
                {insights.tiles.map((tile) => (
                  <StatCard tile={tile} key={tile.key} />
                ))}
              </div>
            )}

            <div className="bento-grid">
              <article className="surface-card route-card">
                <div className="card-head">
                  <div>
                    <div className="eyebrow-mini">ROUTE</div>
                    <h3 className="card-title">运动轨迹</h3>
                  </div>
                  {insights.gpsCount > 0 && (
                    <span className="card-chip">
                      <MapPin size={13} />
                      {insights.gpsCount} 个定位点
                    </span>
                  )}
                </div>
                <RoutePlot points={insights.route} accent={theme.color} />
              </article>

              <MetricChart
                key={detail.id}
                detail={detail}
                metrics={insights.metrics}
              />
            </div>

            <ActivitySupplements detail={detail} />

            <article
              className={`surface-card notes-card ${detail.warnings.length > 0 ? "has-warnings" : ""}`}
            >
              <div className="notes-head">
                <span className="notes-icon">
                  {detail.warnings.length > 0 ? (
                    <TriangleAlert size={17} />
                  ) : (
                    <Info size={17} />
                  )}
                </span>
                <div>
                  <h4>数据说明</h4>
                  <p className="notes-sub">
                    {detail.warnings.length > 0
                      ? `解析时记录了 ${detail.warnings.length} 条提示，转换不会因此中断。`
                      : "采样数据未报告异常，可以放心转换为 FIT。"}
                  </p>
                </div>
                <div className="notes-facts">
                  <span>
                    <Timer size={13} />
                    {detail.splits.length > 0 ? `${detail.splits.length} 个分段圈` : "单圈"}
                  </span>
                  {detail.elapsedMs > detail.durationMs && (
                    <span>总经过 {formatDuration(detail.elapsedMs)}</span>
                  )}
                  <span>
                    <HeartPulse size={13} />
                    {detail.hasHeartRate ? "含心率" : "无心率"}
                  </span>
                  {detail.coordinateConverted && (
                    <span>
                      <MapPin size={13} />
                      GCJ-02 → WGS-84
                    </span>
                  )}
                  <span>{offsetLabel(detail.utcOffsetMin)}</span>
                </div>
              </div>
              {summary.convertError && (
                <p className="notes-error">{summary.convertError}</p>
              )}
              {detail.warnings.length > 0 && (
                <ul className="warning-list">
                  {detail.warnings.map((warning, index) => (
                    <li key={`${warning}-${index}`}>{warning}</li>
                  ))}
                </ul>
              )}
              <div className="notes-foot">
                <span>源格式：{sourceFormatLabel(detail.sourceFormat)}</span>
                <span>采样时间：{formatLocalTime(detail.startMs, detail.utcOffsetMin)} 起</span>
                <span title={detail.sourcePath}>{detail.sourceName}</span>
              </div>
            </article>
          </>
        )}
      </div>
    </div>
  );
}
