import type { ActivityDetail } from "../types";
import {
  formatDistanceAuto,
  formatDuration,
  formatLocalTime,
  formatNumber,
  formatPace,
} from "../lib/format";

function rangeLabel(value: number | null): string {
  return value === null ? "—" : `${formatNumber(value, 0)} m`;
}

export function ActivitySupplements({ detail }: { detail: ActivityDetail }) {
  const { splits, recoveryHeartRates, slopes } = detail;
  if (splits.length === 0 && recoveryHeartRates.length === 0 && slopes.length === 0) {
    return null;
  }

  return (
    <div className="supplement-stack">
      {splits.length > 0 && (
        <article className="surface-card splits-card">
          <div className="card-head">
            <div>
              <div className="eyebrow-mini">SPLITS</div>
              <h3 className="card-title">公里分段</h3>
            </div>
            <span className="card-chip">{splits.length} 段</span>
          </div>
          <div className="splits-table-wrap">
            <table className="splits-table">
              <caption>每段距离、用时、配速、心率、步频、步幅和爬升下降</caption>
              <thead>
                <tr>
                  <th scope="col">段</th>
                  <th scope="col">距离</th>
                  <th scope="col">用时</th>
                  <th scope="col">配速</th>
                  <th scope="col">平均心率</th>
                  <th scope="col">平均步频</th>
                  <th scope="col">平均步幅</th>
                  <th scope="col">爬升 / 下降</th>
                </tr>
              </thead>
              <tbody>
                {splits.map((split) => (
                  <tr key={`${split.index}-${split.distanceM}`}>
                    <td className="split-index">{split.index}</td>
                    <td>{formatDistanceAuto(split.distanceM).text}</td>
                    <td>{formatDuration(split.durationMs)}</td>
                    <td>{split.paceSecPerKm === null ? "—" : formatPace(split.paceSecPerKm)}</td>
                    <td>
                      {split.avgHeartRate === null
                        ? "—"
                        : `${Math.round(split.avgHeartRate)} bpm`}
                    </td>
                    <td>
                      {split.avgCadence === null
                        ? "—"
                        : `${Math.round(split.avgCadence)} 步/分`}
                    </td>
                    <td>
                      {split.avgStrideLengthCm === null
                        ? "—"
                        : `${formatNumber(split.avgStrideLengthCm, 0)} cm`}
                    </td>
                    <td>
                      {split.ascentM === null && split.descentM === null
                        ? "—"
                        : `${rangeLabel(split.ascentM)} / ${rangeLabel(split.descentM)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {slopes.length > 0 && (
        <article className="surface-card slopes-card">
          <div className="card-head">
            <div>
              <div className="eyebrow-mini">SLOPES</div>
              <h3 className="card-title">坡段</h3>
            </div>
            <span className="card-chip">{slopes.length} 段</span>
          </div>
          <div className="splits-table-wrap">
            <table className="splits-table">
              <caption>每段坡度、距离、用时、爬升和起始累计距离</caption>
              <thead>
                <tr>
                  <th scope="col">段</th>
                  <th scope="col">距离</th>
                  <th scope="col">用时</th>
                  <th scope="col">平均坡度</th>
                  <th scope="col">爬升</th>
                  <th scope="col">起始里程</th>
                </tr>
              </thead>
              <tbody>
                {slopes.map((slope) => (
                  <tr key={`${slope.index}-${slope.distanceM}`}>
                    <td className="split-index">{slope.index}</td>
                    <td>{formatDistanceAuto(slope.distanceM).text}</td>
                    <td>{formatDuration(slope.durationMs)}</td>
                    <td>
                      {slope.gradePct === null
                        ? "—"
                        : `${formatNumber(slope.gradePct, 1)}%`}
                    </td>
                    <td>
                      {slope.ascentM === null
                        ? "—"
                        : `${formatNumber(slope.ascentM, 1)} m`}
                    </td>
                    <td>
                      {slope.startDistanceM === null
                        ? "—"
                        : formatDistanceAuto(slope.startDistanceM).text}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}

      {recoveryHeartRates.length > 0 && (
        <article className="surface-card recovery-card">
          <div className="eyebrow-mini">AFTER EXERCISE</div>
          <h3 className="card-title">运动后恢复心率</h3>
          <p className="recovery-summary">
            {formatLocalTime(
              recoveryHeartRates[0].tMs,
              detail.utcOffsetMin,
            )}{" "}
            起记录 {recoveryHeartRates.length} 个采样：
            <strong>{recoveryHeartRates[0].bpm} bpm</strong>
            {" → "}
            <strong>{recoveryHeartRates[recoveryHeartRates.length - 1].bpm} bpm</strong>
          </p>
        </article>
      )}
    </div>
  );
}
