import type { ActivityDetail, ThemeMode } from "../types";
import {
  average,
  formatNumber,
  formatPace,
  formatPaceValue,
  formatSpeed,
  formatSpeedKmh,
  maxOf,
  minOf,
} from "./format";
import {
  cadenceLabel,
  cadenceUnit,
  isFootSport,
  paceDistance,
  paceUnit,
} from "./sport";
import type { GeoPoint } from "./route";

export type ChartMetricKey =
  | "heartRate"
  | "pace"
  | "speed"
  | "altitude"
  | "cadence"
  | "groundContactTime"
  | "verticalOscillation"
  | "verticalRatio"
  | "groundContactBalance"
  | "power"
  | "jumpSpeed"
  | "bloodOxygen";

export interface ChartPoint {
  x: number;
  tMs: number;
  y: number;
}

export interface ChartMetric {
  key: ChartMetricKey;
  label: string;
  unit: string;
  color: string;
  points: ChartPoint[];
  summary: string;
  formatValue: (value: number) => string;
  formatTick: (value: number) => string;
}

export interface StatTile {
  key:
    | "primary"
    | "heartRate"
    | "cadence"
    | "altitude"
    | "groundContactTime"
    | "verticalOscillation"
    | "verticalRatio"
    | "groundContactBalance"
    | "power"
    | "jumpSpeed"
    | "bloodOxygen";
  label: string;
  value: string;
  unit: string;
  sub: string;
}

export interface ActivityInsights {
  tiles: StatTile[];
  metrics: ChartMetric[];
  route: GeoPoint[];
  gpsCount: number;
}

type MetricPalette = Record<ChartMetricKey, string>;

const LIGHT_METRIC_COLORS: MetricPalette = {
  heartRate: "#ff5a30",
  pace: "#325ef6",
  speed: "#325ef6",
  altitude: "#6f883d",
  cadence: "#d49017",
  groundContactTime: "#8a5cf6",
  verticalOscillation: "#129c80",
  verticalRatio: "#c04f92",
  groundContactBalance: "#4c7bd9",
  power: "#b86a1f",
  jumpSpeed: "#168f9f",
  bloodOxygen: "#1f8fc2",
};

const DARK_METRIC_COLORS: MetricPalette = {
  heartRate: "#ff7a56",
  pace: "#86a2ff",
  speed: "#86a2ff",
  altitude: "#b3c982",
  cadence: "#eab24d",
  groundContactTime: "#b49aff",
  verticalOscillation: "#58c8ae",
  verticalRatio: "#ec8cc0",
  groundContactBalance: "#8eaaff",
  power: "#e6ac55",
  jumpSpeed: "#60d3d8",
  bloodOxygen: "#68c5ee",
};

const CHART_POINT_LIMIT = 1300;

export function downsampleLttb<T extends { x: number; y: number }>(
  data: T[],
  threshold = CHART_POINT_LIMIT,
): T[] {
  if (data.length <= threshold || threshold < 3) return data;
  const sampled: T[] = [];
  const bucketSize = (data.length - 2) / (threshold - 2);
  let anchor = 0;
  sampled.push(data[0]);

  for (let bucket = 0; bucket < threshold - 2; bucket += 1) {
    const averageStart = Math.floor((bucket + 1) * bucketSize) + 1;
    const averageEnd = Math.min(
      Math.floor((bucket + 2) * bucketSize) + 1,
      data.length,
    );
    let averageX = 0;
    let averageY = 0;
    const averageCount = Math.max(1, averageEnd - averageStart);
    for (let index = averageStart; index < averageEnd; index += 1) {
      averageX += data[index].x;
      averageY += data[index].y;
    }
    averageX /= averageCount;
    averageY /= averageCount;

    const rangeStart = Math.floor(bucket * bucketSize) + 1;
    const rangeEnd = Math.min(
      Math.floor((bucket + 1) * bucketSize) + 1,
      data.length - 1,
    );
    const anchorPoint = data[anchor];
    let maxArea = -1;
    let selected = rangeStart;
    for (let index = rangeStart; index < rangeEnd; index += 1) {
      const area = Math.abs(
        (anchorPoint.x - averageX) * (data[index].y - anchorPoint.y) -
          (anchorPoint.x - data[index].x) * (averageY - anchorPoint.y),
      );
      if (area > maxArea) {
        maxArea = area;
        selected = index;
      }
    }
    sampled.push(data[selected]);
    anchor = selected;
  }

  sampled.push(data[data.length - 1]);
  return sampled;
}

function makePoints(
  detail: ActivityDetail,
  read: (sample: ActivityDetail["samples"][number]) => number | null,
): ChartPoint[] {
  const points: ChartPoint[] = [];
  for (const sample of detail.samples) {
    const value = read(sample);
    if (value === null || !Number.isFinite(value)) continue;
    points.push({
      x: (sample.tMs - detail.startMs) / 1000,
      tMs: sample.tMs,
      y: value,
    });
  }
  return downsampleLttb(points);
}

function makeHeartRateMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = detail.samples
    .map((sample) => sample.heartRate)
    .filter((value): value is number => value !== null);
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.heartRate);
  const mean = average(raw);
  const highest = maxOf(raw);
  return {
    key: "heartRate",
    label: "心率",
    unit: "bpm",
    color: colors.heartRate,
    points,
    summary: `平均 ${Math.round(mean ?? 0)} · 最高 ${Math.round(highest ?? 0)} bpm`,
    formatValue: (value) => `${Math.round(value)} bpm`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makePaceMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const per = paceDistance(detail.sportKey);
  const unit = paceUnit(detail.sportKey);
  const minimumSpeed = detail.sportKey === "swimming" ? 0.15 : 0.5;
  const points: ChartPoint[] = [];
  for (const sample of detail.samples) {
    if (sample.speedMps === null || sample.speedMps < minimumSpeed) continue;
    points.push({
      x: (sample.tMs - detail.startMs) / 1000,
      tMs: sample.tMs,
      y: per / sample.speedMps,
    });
  }
  if (points.length < 2) return null;
  const best = minOf(points.map((point) => point.y));
  return {
    key: "pace",
    label: "配速",
    unit,
    color: colors.pace,
    points: downsampleLttb(points),
    summary:
      best === null
        ? ""
        : `最快 ${formatPace(best, unit)} · 越低越快`,
    formatValue: (value) => `${formatPaceValue(value)}${unit}`,
    formatTick: (value) => formatPaceValue(value),
  };
}

function makeSpeedMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = detail.samples
    .map((sample) => sample.speedMps)
    .filter((value): value is number => value !== null);
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) =>
    sample.speedMps === null ? null : sample.speedMps * 3.6,
  );
  const highest = maxOf(raw);
  return {
    key: "speed",
    label: "速度",
    unit: "km/h",
    color: colors.speed,
    points,
    summary:
      highest === null ? "" : `最高 ${formatNumber(highest * 3.6, 1)} km/h`,
    formatValue: (value) => `${formatNumber(value, 1)} km/h`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makeAltitudeMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = detail.samples
    .map((sample) => sample.altitudeM)
    .filter((value): value is number => value !== null);
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.altitudeM);
  const lowest = minOf(raw);
  const highest = maxOf(raw);
  return {
    key: "altitude",
    label: "海拔",
    unit: "m",
    color: colors.altitude,
    points,
    summary:
      lowest === null || highest === null
        ? ""
        : `范围 ${formatNumber(lowest, 0)}–${formatNumber(highest, 0)} m`,
    formatValue: (value) => `${formatNumber(value, 0)} m`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makeCadenceMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = detail.samples
    .map((sample) => sample.cadence)
    .filter((value): value is number => value !== null);
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.cadence);
  const mean = average(raw);
  const unit = cadenceUnit(detail.sportKey);
  return {
    key: "cadence",
    label: cadenceLabel(detail.sportKey),
    unit,
    color: colors.cadence,
    points,
    summary: `平均 ${Math.round(mean ?? 0)} ${unit}`,
    formatValue: (value) => `${Math.round(value)} ${unit}`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makeGroundContactTimeMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = numeric(detail.samples.map((sample) => sample.groundContactTimeMs));
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.groundContactTimeMs);
  const mean = average(raw);
  const highest = maxOf(raw);
  return {
    key: "groundContactTime",
    label: "触地时间",
    unit: "ms",
    color: colors.groundContactTime,
    points,
    summary: `平均 ${Math.round(mean ?? 0)} · 最高 ${Math.round(highest ?? 0)} ms`,
    formatValue: (value) => `${Math.round(value)} ms`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makeVerticalOscillationMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = numeric(detail.samples.map((sample) => sample.verticalOscillationCm));
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.verticalOscillationCm);
  const mean = average(raw);
  const highest = maxOf(raw);
  return {
    key: "verticalOscillation",
    label: "垂直振幅",
    unit: "cm",
    color: colors.verticalOscillation,
    points,
    summary: `平均 ${formatNumber(mean ?? 0, 1)} · 最高 ${formatNumber(highest ?? 0, 1)} cm`,
    formatValue: (value) => `${formatNumber(value, 1)} cm`,
    formatTick: (value) => formatNumber(value, 1),
  };
}

function makeVerticalRatioMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const values = numeric(detail.samples.map((sample) => sample.verticalRatioPct));
  if (values.length < 2) return null;
  const estimated = detail.samples.some(
    (sample) => sample.verticalRatioPct !== null && sample.verticalRatioEstimated,
  );
  const points = makePoints(detail, (sample) => sample.verticalRatioPct);
  const mean = average(values);
  return {
    key: "verticalRatio",
    label: estimated ? "垂直步幅比（估算）" : "垂直步幅比",
    unit: "%",
    color: colors.verticalRatio,
    points,
    summary: `平均 ${formatNumber(mean ?? 0, 1)}%${estimated ? " · 由垂直振幅与步幅估算" : ""}`,
    formatValue: (value) =>
      `${formatNumber(value, 1)}%${estimated ? "（估算）" : ""}`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makeGroundContactBalanceMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = numeric(
    detail.samples.map((sample) => sample.leftGroundContactBalancePct),
  );
  if (raw.length < 2) return null;
  const points = makePoints(
    detail,
    (sample) => sample.leftGroundContactBalancePct,
  );
  const leftMean = average(raw);
  return {
    key: "groundContactBalance",
    label: "左右触地平衡",
    unit: "%",
    color: colors.groundContactBalance,
    points,
    summary:
      leftMean === null
        ? ""
        : `平均 左 ${formatNumber(leftMean, 1)}% / 右 ${formatNumber(100 - leftMean, 1)}%`,
    formatValue: (value) =>
      `左 ${formatNumber(value, 1)}% / 右 ${formatNumber(100 - value, 1)}%`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makePowerMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = numeric(detail.samples.map((sample) => sample.powerW));
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.powerW);
  const mean = average(raw);
  const highest = maxOf(raw);
  return {
    key: "power",
    label: "功率",
    unit: "W",
    color: colors.power,
    points,
    summary: `平均 ${Math.round(mean ?? 0)} · 最高 ${Math.round(highest ?? 0)} W`,
    formatValue: (value) => `${Math.round(value)} W`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makeJumpSpeedMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = numeric(detail.samples.map((sample) => sample.jumpSpeedPerMin));
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.jumpSpeedPerMin);
  const mean = average(raw);
  const highest = maxOf(raw);
  return {
    key: "jumpSpeed",
    label: "跳绳速度",
    unit: "个/分",
    color: colors.jumpSpeed,
    points,
    summary: `平均 ${Math.round(mean ?? 0)} · 最高 ${Math.round(highest ?? 0)} 个/分`,
    formatValue: (value) => `${Math.round(value)} 个/分`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function makeBloodOxygenMetric(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric | null {
  const raw = numeric(detail.samples.map((sample) => sample.bloodOxygenPct));
  if (raw.length < 2) return null;
  const points = makePoints(detail, (sample) => sample.bloodOxygenPct);
  const mean = average(raw);
  const lowest = minOf(raw);
  return {
    key: "bloodOxygen",
    label: "血氧",
    unit: "%",
    color: colors.bloodOxygen,
    points,
    summary: `平均 ${Math.round(mean ?? 0)}% · 最低 ${Math.round(lowest ?? 0)}%`,
    formatValue: (value) => `${Math.round(value)}%`,
    formatTick: (value) => formatNumber(value, 0),
  };
}

function buildChartMetrics(
  detail: ActivityDetail,
  colors: MetricPalette,
): ChartMetric[] {
  const metrics: Array<ChartMetric | null> = [makeHeartRateMetric(detail, colors)];
  if (isFootSport(detail.sportKey) || detail.sportKey === "swimming") {
    metrics.push(makePaceMetric(detail, colors));
  } else {
    metrics.push(makeSpeedMetric(detail, colors));
  }
  metrics.push(
    makeAltitudeMetric(detail, colors),
    makeCadenceMetric(detail, colors),
    makeGroundContactTimeMetric(detail, colors),
    makeVerticalOscillationMetric(detail, colors),
    makeVerticalRatioMetric(detail, colors),
    makeGroundContactBalanceMetric(detail, colors),
    makePowerMetric(detail, colors),
    makeJumpSpeedMetric(detail, colors),
    makeBloodOxygenMetric(detail, colors),
  );
  return metrics.filter((metric): metric is ChartMetric => metric !== null);
}

function numeric(values: Array<number | null>): number[] {
  return values.filter((value): value is number => value !== null);
}

function buildTiles(detail: ActivityDetail): StatTile[] {
  const tiles: StatTile[] = [];
  const speedSamples = numeric(detail.samples.map((sample) => sample.speedMps));
  const meanSampleSpeed = average(speedSamples);
  const totalSeconds = detail.durationMs / 1000;
  const averageSpeed =
    detail.distanceM !== null && detail.distanceM > 0 && totalSeconds > 0
      ? detail.distanceM / totalSeconds
      : meanSampleSpeed;
  const highestSpeed = maxOf(speedSamples);
  const per = paceDistance(detail.sportKey);
  const unit = paceUnit(detail.sportKey);
  const footOrSwim = isFootSport(detail.sportKey) || detail.sportKey === "swimming";

  if (averageSpeed !== null && averageSpeed > 0) {
    if (footOrSwim) {
      tiles.push({
        key: "primary",
        label: "平均配速",
        value: formatPaceValue(per / averageSpeed),
        unit,
        sub:
          highestSpeed !== null && highestSpeed > 0
            ? `最快 ${formatPace(per / highestSpeed, unit)}`
            : "来自活动总览",
      });
    } else {
      tiles.push({
        key: "primary",
        label: "平均速度",
        value: formatSpeedKmh(averageSpeed),
        unit: "km/h",
        sub: highestSpeed !== null ? `最高 ${formatSpeed(highestSpeed)}` : "来自活动总览",
      });
    }
  } else if (highestSpeed !== null && highestSpeed > 0) {
    tiles.push({
      key: "primary",
      label: "最高速度",
      value: formatSpeedKmh(highestSpeed),
      unit: "km/h",
      sub: "来自速度采样",
    });
  }

  const heartRates = numeric(detail.samples.map((sample) => sample.heartRate));
  if (heartRates.length > 0) {
    tiles.push({
      key: "heartRate",
      label: "平均心率",
      value: String(Math.round(average(heartRates) ?? 0)),
      unit: "bpm",
      sub: `最高 ${Math.round(maxOf(heartRates) ?? 0)} bpm`,
    });
  }

  const cadences = numeric(detail.samples.map((sample) => sample.cadence));
  if (cadences.length > 0) {
    tiles.push({
      key: "cadence",
      label: `平均${cadenceLabel(detail.sportKey)}`,
      value: String(Math.round(average(cadences) ?? 0)),
      unit: cadenceUnit(detail.sportKey),
      sub: `最高 ${Math.round(maxOf(cadences) ?? 0)} ${cadenceUnit(detail.sportKey)}`,
    });
  }

  const altitudes = numeric(detail.samples.map((sample) => sample.altitudeM));
  if (altitudes.length > 0) {
    const lowest = Math.round(minOf(altitudes) ?? 0);
    const highest = Math.round(maxOf(altitudes) ?? 0);
    tiles.push({
      key: "altitude",
      label: "海拔范围",
      value: `${formatNumber(lowest, 0)}–${formatNumber(highest, 0)}`,
      unit: "m",
      sub: "本段记录的最低与最高海拔",
    });
  }

  const groundContactTimes = numeric(
    detail.samples.map((sample) => sample.groundContactTimeMs),
  );
  if (groundContactTimes.length > 0) {
    tiles.push({
      key: "groundContactTime",
      label: "平均触地时间",
      value: String(Math.round(average(groundContactTimes) ?? 0)),
      unit: "ms",
      sub: `范围 ${Math.round(minOf(groundContactTimes) ?? 0)}–${Math.round(maxOf(groundContactTimes) ?? 0)} ms`,
    });
  }

  const verticalOscillations = numeric(
    detail.samples.map((sample) => sample.verticalOscillationCm),
  );
  if (verticalOscillations.length > 0) {
    tiles.push({
      key: "verticalOscillation",
      label: "平均垂直振幅",
      value: formatNumber(average(verticalOscillations) ?? 0, 1),
      unit: "cm",
      sub: `范围 ${formatNumber(minOf(verticalOscillations) ?? 0, 1)}–${formatNumber(maxOf(verticalOscillations) ?? 0, 1)} cm`,
    });
  }

  const verticalRatios = numeric(
    detail.samples.map((sample) => sample.verticalRatioPct),
  );
  if (verticalRatios.length > 0) {
    const estimated = detail.samples.some(
      (sample) => sample.verticalRatioPct !== null && sample.verticalRatioEstimated,
    );
    tiles.push({
      key: "verticalRatio",
      label: "垂直步幅比",
      value: formatNumber(average(verticalRatios) ?? 0, 1),
      unit: "%",
      sub: estimated
        ? "由垂直振幅与步幅估算"
        : "本段记录的平均值",
    });
  }

  const contactBalance = numeric(
    detail.samples.map((sample) => sample.leftGroundContactBalancePct),
  );
  if (contactBalance.length > 0) {
    const left = average(contactBalance) ?? 0;
    tiles.push({
      key: "groundContactBalance",
      label: "左右触地平衡",
      value: `${formatNumber(left, 1)} / ${formatNumber(100 - left, 1)}`,
      unit: "%",
      sub: "左脚 / 右脚",
    });
  }

  const powers = numeric(detail.samples.map((sample) => sample.powerW));
  if (powers.length > 0) {
    tiles.push({
      key: "power",
      label: "平均功率",
      value: String(Math.round(average(powers) ?? 0)),
      unit: "W",
      sub: `最高 ${Math.round(maxOf(powers) ?? 0)} W`,
    });
  }

  const jumpSpeeds = numeric(
    detail.samples.map((sample) => sample.jumpSpeedPerMin),
  );
  if (jumpSpeeds.length > 0) {
    tiles.push({
      key: "jumpSpeed",
      label: "平均跳绳速度",
      value: String(Math.round(average(jumpSpeeds) ?? 0)),
      unit: "个/分",
      sub: `最高 ${Math.round(maxOf(jumpSpeeds) ?? 0)} 个/分`,
    });
  }

  const bloodOxygen = numeric(
    detail.samples.map((sample) => sample.bloodOxygenPct),
  );
  if (bloodOxygen.length > 0) {
    tiles.push({
      key: "bloodOxygen",
      label: "平均血氧",
      value: String(Math.round(average(bloodOxygen) ?? 0)),
      unit: "%",
      sub: `最低 ${Math.round(minOf(bloodOxygen) ?? 0)}%`,
    });
  }

  return tiles;
}

export function buildActivityInsights(
  detail: ActivityDetail,
  mode: ThemeMode = "light",
): ActivityInsights {
  const route: GeoPoint[] = [];
  for (const sample of detail.samples) {
    if (sample.lat !== null && sample.lon !== null) {
      route.push({ lat: sample.lat, lon: sample.lon });
    }
  }
  return {
    tiles: buildTiles(detail),
    metrics: buildChartMetrics(
      detail,
      mode === "dark" ? DARK_METRIC_COLORS : LIGHT_METRIC_COLORS,
    ),
    route,
    gpsCount: route.length,
  };
}
