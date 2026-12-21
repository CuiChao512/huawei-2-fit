import { useEffect, useId, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { ChartMetric, ChartPoint } from "../lib/activity";
import {
  formatAxisClock,
  formatClock,
  formatLocalTime,
} from "../lib/format";
import type { ActivityDetail } from "../types";
import { useThemeMode } from "../theme-context";

export function MetricChart({
  detail,
  metrics,
}: {
  detail: ActivityDetail;
  metrics: ChartMetric[];
}) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const { mode } = useThemeMode();
  const dark = mode === "dark";
  const gridColor = dark ? "#2c3831" : "#e8e7de";
  const axisColor = dark ? "#849189" : "#8a9089";
  const cursorColor = dark ? "rgba(255,255,255,0.28)" : "rgba(23,28,25,0.25)";
  const activeDotStroke = dark ? "#1b241f" : "#fffdf8";
  const [selectedKey, setSelectedKey] = useState(metrics[0]?.key ?? null);

  useEffect(() => {
    if (!metrics.some((metric) => metric.key === selectedKey)) {
      setSelectedKey(metrics[0]?.key ?? null);
    }
  }, [metrics, selectedKey]);

  const metric =
    metrics.find((candidate) => candidate.key === selectedKey) ?? metrics[0];
  const totalSeconds = Math.max(1, detail.durationMs / 1000);
  const fillId = `metric-fill-${id}`;

  const domain = useMemo(() => {
    if (!metric || metric.points.length === 0) return [0, 1] as [number, number];
    let lowest = Number.POSITIVE_INFINITY;
    let highest = Number.NEGATIVE_INFINITY;
    for (const point of metric.points) {
      if (point.y < lowest) lowest = point.y;
      if (point.y > highest) highest = point.y;
    }
    const span = highest - lowest;
    const padding = span > 0 ? span * 0.14 : Math.max(1, Math.abs(highest) * 0.06);
    return [lowest - padding, highest + padding] as [number, number];
  }, [metric]);

  const pauseBands = useMemo(
    () =>
      detail.pauses
        .map((pause) => ({
          start: (pause.startMs - detail.startMs) / 1000,
          end: (pause.endMs - detail.startMs) / 1000,
        }))
        .filter((pause) => pause.end > 0 && pause.start < totalSeconds),
    [detail, totalSeconds],
  );

  return (
    <article className="surface-card chart-card">
      <div className="card-head chart-head">
        <div>
          <div className="eyebrow-mini">TIMELINE</div>
          <h3 className="card-title">时间序列</h3>
        </div>
        {metrics.length > 0 && (
          <div className="metric-tabs" role="tablist" aria-label="选择图表指标">
            {metrics.map((candidate) => (
              <button
                key={candidate.key}
                type="button"
                role="tab"
                aria-selected={candidate.key === metric?.key}
                className={`metric-tab ${candidate.key === metric?.key ? "is-active" : ""}`}
                onClick={() => setSelectedKey(candidate.key)}
              >
                <i style={{ background: candidate.color }} />
                {candidate.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {metric ? (
        <>
          <div className="metric-subline">
            <span style={{ color: metric.color }} className="metric-swatch" />
            <span>{metric.summary}</span>
          </div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={metric.points}
                margin={{ top: 10, right: 10, bottom: 2, left: 0 }}
              >
                <defs>
                  <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={metric.color} stopOpacity={0.28} />
                    <stop offset="85%" stopColor={metric.color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke={gridColor}
                  strokeDasharray="3 7"
                />
                {pauseBands.map((pause, index) => (
                  <ReferenceArea
                    key={`${pause.start}-${index}`}
                    x1={Math.max(0, pause.start)}
                    x2={Math.min(totalSeconds, pause.end)}
                    fill={dark ? "#ffffff" : "#171c19"}
                    fillOpacity={dark ? 0.055 : 0.045}
                    stroke="none"
                    ifOverflow="hidden"
                  />
                ))}
                <XAxis
                  dataKey="x"
                  type="number"
                  domain={[0, totalSeconds]}
                  tickCount={5}
                  tickFormatter={formatAxisClock}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  tickMargin={10}
                  minTickGap={24}
                />
                <YAxis
                  domain={domain}
                  width={46}
                  tickCount={4}
                  tickFormatter={metric.formatTick}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: axisColor, fontSize: 11 }}
                />
                <Tooltip
                  cursor={{
                    stroke: cursorColor,
                    strokeWidth: 1,
                    strokeDasharray: "4 4",
                  }}
                  content={(tooltipProps) => {
                    if (
                      !tooltipProps.active ||
                      !tooltipProps.payload ||
                      tooltipProps.payload.length === 0
                    ) {
                      return null;
                    }
                    const point = tooltipProps.payload[0].payload as ChartPoint;
                    return (
                      <div className="chart-tooltip">
                        <span className="tooltip-time">
                          {formatClock(point.x)} · {formatLocalTime(point.tMs, detail.utcOffsetMin)}
                        </span>
                        <span className="tooltip-value">
                          <i style={{ background: metric.color }} />
                          {metric.label}
                          <strong>{metric.formatValue(point.y)}</strong>
                        </span>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="y"
                  stroke={metric.color}
                  strokeWidth={2.4}
                  fill={`url(#${fillId})`}
                  baseValue={domain[0]}
                  dot={false}
                  activeDot={{
                    r: 4,
                    stroke: activeDotStroke,
                    strokeWidth: 2,
                    fill: metric.color,
                  }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-foot">
            <span>页面展示已降采样 · 转换使用完整记录</span>
            <span>
              {pauseBands.length > 0
                ? "浅色区为暂停区间"
                : `${detail.sampleCount} 个采样点`}
            </span>
          </div>
        </>
      ) : (
        <div className="chart-empty">
          <span className="chart-empty-mark">∿</span>
          <strong>暂时画不出时间序列</strong>
          <p>这条活动没有至少两个可用的心率、速度、海拔、步频、跑姿或功率采样点。</p>
        </div>
      )}
    </article>
  );
}
