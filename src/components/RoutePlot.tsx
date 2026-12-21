import { useId, useMemo } from "react";

import { projectRoute, routeToPath, simplifyPolyline, type GeoPoint } from "../lib/route";
import { useThemeMode } from "../theme-context";

export function RoutePlot({
  points,
  accent = "#ff5a30",
}: {
  points: GeoPoint[];
  accent?: string;
}) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const { mode } = useThemeMode();
  const gradientId = `route-gradient-${id}`;
  const dotPatternId = `route-dots-${id}`;

  const geometry = useMemo(() => {
    if (points.length === 0) {
      return null;
    }
    let sampled = points;
    if (points.length > 8000) {
      const stride = Math.ceil(points.length / 8000);
      sampled = points.filter(
        (_, index) => index % stride === 0 || index === points.length - 1,
      );
    }
    const projected = projectRoute(sampled, 360, 260, 24);
    const simplified = simplifyPolyline(projected, 0.55);
    return {
      path: routeToPath(simplified),
      start: projected[0],
      end: projected[projected.length - 1],
      differs:
        Math.abs(projected[0].x - projected[projected.length - 1].x) +
          Math.abs(projected[0].y - projected[projected.length - 1].y) >
        0.5,
    };
  }, [points]);

  if (!geometry) {
    return (
      <div className="route-empty">
        <div className="route-empty-icon">
          <svg viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true">
            <circle cx="24" cy="24" r="23" stroke="currentColor" strokeDasharray="4 5" />
            <path d="M14 29c5-1 6-9 11-9s5 6 9 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <circle cx="14" cy="29" r="2.6" fill="currentColor" />
            <circle cx="34" cy="24" r="2.6" fill="currentColor" />
          </svg>
        </div>
        <strong>这次运动没有 GPS 轨迹</strong>
        <p>室内运动或未记录位置的活动仍会保留心率、速度等采样数据。</p>
      </div>
    );
  }

  return (
    <div className="route-canvas">
      <svg
        viewBox="0 0 360 260"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="运动轨迹示意图，不含地图底图"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#d7ff74" />
            <stop offset="55%" stopColor={accent} />
            <stop offset="100%" stopColor="#ff8a5c" />
          </linearGradient>
          <pattern id={dotPatternId} width="18" height="18" patternUnits="userSpaceOnUse">
            <circle
              cx="1.3"
              cy="1.3"
              r="1"
              fill={mode === "dark" ? "rgba(255,255,255,0.12)" : "rgba(23,27,25,0.13)"}
            />
          </pattern>
        </defs>
        <rect x="0" y="0" width="360" height="260" rx="20" fill={`url(#${dotPatternId})`} />
        <path
          d={geometry.path}
          fill="none"
          stroke={accent}
          strokeOpacity="0.14"
          strokeWidth="11"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={geometry.path}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {geometry.differs && (
          <circle
            cx={geometry.end.x}
            cy={geometry.end.y}
            r="6.4"
            fill={accent}
            stroke="#fffdf7"
            strokeWidth="2.6"
          />
        )}
        <circle
          cx={geometry.start.x}
          cy={geometry.start.y}
          r="6.4"
          fill="#d7ff74"
          stroke="#171c19"
          strokeWidth="2.6"
        />
      </svg>
      <div className="route-legend">
        <span>
          <i className="legend-dot legend-start" />
          起点
        </span>
        <span>
          <i className="legend-dot legend-end" style={{ background: accent }} />
          终点
        </span>
        <span className="route-legend-note">轨迹示意 · 无底图</span>
      </div>
    </div>
  );
}
