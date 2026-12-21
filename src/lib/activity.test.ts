import { describe, expect, it } from "vitest";

import type { ActivityDetail, Sample, SportKey } from "../types";
import {
  buildActivityInsights,
  downsampleLttb,
  type ChartPoint,
} from "./activity";

function sample(seconds: number, overrides: Partial<Sample> = {}): Sample {
  return {
    tMs: 1_700_000_000_000 + seconds * 1000,
    lat: 31.23 + seconds * 0.0001,
    lon: 121.47 + seconds * 0.0001,
    altitudeM: 10 + seconds,
    heartRate: 120 + seconds,
    speedMps: 3,
    cadence: 180,
    distanceM: seconds * 3,
    groundContactTimeMs: null,
    verticalOscillationCm: null,
    verticalRatioPct: null,
    leftGroundContactBalancePct: null,
    verticalRatioEstimated: false,
    powerW: null,
    jumpSpeedPerMin: null,
    bloodOxygenPct: null,
    ...overrides,
  };
}

function detail(sportKey: SportKey, samples: Sample[]): ActivityDetail {
  return {
    id: "test",
    sourcePath: "/tmp/test.json",
    sourceName: "test.json",
    recordIndex: 0,
    sourceFormat: "attribute",
    sportId: 4,
    sportName: "测试运动",
    sportKey,
    startMs: 1_700_000_000_000,
    utcOffsetMin: 480,
    durationMs: samples.length > 1 ? (samples[samples.length - 1].tMs - 1_700_000_000_000) : 0,
    elapsedMs: samples.length > 1 ? (samples[samples.length - 1].tMs - 1_700_000_000_000) : 0,
    distanceM: samples.length > 1 ? (samples[samples.length - 1].distanceM ?? null) : null,
    caloriesKcal: 100,
    durationEstimated: false,
    distanceEstimated: false,
    hasGps: true,
    hasHeartRate: true,
    hasSpeed: true,
    hasAltitude: true,
    hasCadence: true,
    coordinateConverted: false,
    sampleCount: samples.length,
    warningCount: 0,
    convertError: null,
    samples,
    pauses: [],
    warnings: [],
    splits: [],
    recoveryHeartRates: [],
    slopes: [],
  };
}

describe("activity insights", () => {
  it("builds chart metrics in a stable order for a run", () => {
    const insights = buildActivityInsights(
      detail("running", [sample(0), sample(1), sample(2), sample(3)]),
    );
    expect(insights.metrics.map((metric) => metric.key)).toEqual([
      "heartRate",
      "pace",
      "altitude",
      "cadence",
    ]);
    expect(insights.route).toHaveLength(4);
    expect(insights.gpsCount).toBe(4);
    expect(insights.tiles.map((tile) => tile.key)).toEqual([
      "primary",
      "heartRate",
      "cadence",
      "altitude",
    ]);

    const heartRate = insights.metrics[0];
    expect(heartRate.unit).toBe("bpm");
    expect(heartRate.formatValue(128)).toBe("128 bpm");
    const pace = insights.metrics[1];
    expect(pace.unit).toBe("/km");
    expect(pace.formatValue(300)).toBe("5'00\"/km");
    expect(insights.tiles[0].unit).toBe("/km");
  });

  it("uses speed instead of pace for cycling", () => {
    const insights = buildActivityInsights(
      detail("cycling", [
        sample(0, { speedMps: 6 }),
        sample(1, { speedMps: 8 }),
        sample(2, { speedMps: 7 }),
      ]),
    );
    expect(insights.metrics.map((metric) => metric.key)).toContain("speed");
    expect(insights.metrics.map((metric) => metric.key)).not.toContain("pace");
    const speed = insights.metrics.find((metric) => metric.key === "speed")!;
    expect(speed.unit).toBe("km/h");
    expect(speed.formatValue(18)).toBe("18.0 km/h");
    expect(insights.tiles[0].label).toBe("平均速度");
  });

  it("uses a 100 meter pace for swimming", () => {
    const insights = buildActivityInsights(
      detail("swimming", [
        sample(0, { speedMps: 1, lat: null, lon: null, altitudeM: null, cadence: null }),
        sample(1, { speedMps: 1, lat: null, lon: null, altitudeM: null, cadence: null }),
      ]),
    );
    const pace = insights.metrics.find((metric) => metric.key === "pace")!;
    expect(pace.unit).toBe("/100m");
    expect(pace.formatValue(120)).toBe("2'00\"/100m");
    expect(insights.route).toHaveLength(0);
    expect(insights.metrics.map((metric) => metric.key)).not.toContain("altitude");
  });

  it("omits chart metrics that do not have enough points", () => {
    const insights = buildActivityInsights(
      detail("running", [
        sample(0, {
          lat: null,
          lon: null,
          altitudeM: null,
          cadence: null,
          speedMps: null,
        }),
        sample(1, {
          lat: null,
          lon: null,
          altitudeM: null,
          cadence: null,
          speedMps: null,
        }),
      ]),
    );
    expect(insights.metrics.map((metric) => metric.key)).toEqual(["heartRate"]);
  });

  it("uses the brighter palette for dark mode", () => {
    const insights = buildActivityInsights(
      detail("running", [sample(0), sample(1), sample(2)]),
      "dark",
    );
    expect(insights.metrics.find((metric) => metric.key === "heartRate")?.color).toBe(
      "#ff7a56",
    );
    expect(insights.metrics.find((metric) => metric.key === "pace")?.color).toBe(
      "#86a2ff",
    );
  });

  it("shows running dynamics with a derived vertical ratio label", () => {
    const insights = buildActivityInsights(
      detail("running", [
        sample(0, {
          groundContactTimeMs: 300,
          verticalOscillationCm: 9.5,
          leftGroundContactBalancePct: 49.5,
          verticalRatioPct: 9.5,
          verticalRatioEstimated: true,
        }),
        sample(5, {
          groundContactTimeMs: 310,
          verticalOscillationCm: 10,
          leftGroundContactBalancePct: 50.5,
          verticalRatioPct: 9.2,
          verticalRatioEstimated: true,
        }),
      ]),
    );

    expect(insights.metrics.map((metric) => metric.key)).toEqual(
      expect.arrayContaining([
        "groundContactTime",
        "verticalOscillation",
        "verticalRatio",
        "groundContactBalance",
      ]),
    );
    const ratio = insights.metrics.find((metric) => metric.key === "verticalRatio")!;
    expect(ratio.label).toBe("垂直步幅比（估算）");
    expect(ratio.summary).toContain("估算");
    expect(ratio.formatValue(9.5)).toContain("估算");

    const balance = insights.metrics.find(
      (metric) => metric.key === "groundContactBalance",
    )!;
    expect(balance.formatValue(49.5)).toBe("左 49.5% / 右 50.5%");
    expect(balance.summary).toContain("左 50.0% / 右 50.0%");

    expect(insights.tiles.find((tile) => tile.key === "groundContactTime")).toMatchObject({
      label: "平均触地时间",
      value: "305",
      unit: "ms",
    });
    expect(insights.tiles.find((tile) => tile.key === "verticalRatio")).toMatchObject({
      label: "垂直步幅比",
      value: "9.4",
      unit: "%",
      sub: "由垂直振幅与步幅估算",
    });
    expect(insights.tiles.find((tile) => tile.key === "groundContactBalance")).toMatchObject({
      label: "左右触地平衡",
      value: "50.0 / 50.0",
      unit: "%",
      sub: "左脚 / 右脚",
    });
  });

  it("shows cycling power when samples exist", () => {
    const insights = buildActivityInsights(
      detail("cycling", [sample(0, { powerW: 0 }), sample(5, { powerW: 180 })]),
    );

    const power = insights.metrics.find((metric) => metric.key === "power")!;
    expect(power.label).toBe("功率");
    expect(power.unit).toBe("W");
    expect(power.summary).toBe("平均 90 · 最高 180 W");
    expect(insights.tiles.find((tile) => tile.key === "power")).toMatchObject({
      label: "平均功率",
      value: "90",
      unit: "W",
    });
  });

  it("shows jump-rope speed as its own metric", () => {
    const insights = buildActivityInsights(
      detail("fitness", [
        sample(0, { speedMps: null, cadence: null, jumpSpeedPerMin: 100 }),
        sample(5, { speedMps: null, cadence: null, jumpSpeedPerMin: 102 }),
      ]),
    );

    const jumpSpeed = insights.metrics.find((metric) => metric.key === "jumpSpeed")!;
    expect(jumpSpeed.label).toBe("跳绳速度");
    expect(jumpSpeed.unit).toBe("个/分");
    expect(jumpSpeed.summary).toBe("平均 101 · 最高 102 个/分");
    expect(insights.metrics.find((metric) => metric.key === "cadence")).toBeUndefined();
    expect(insights.tiles.find((tile) => tile.key === "jumpSpeed")).toMatchObject({
      label: "平均跳绳速度",
      value: "101",
      unit: "个/分",
      sub: "最高 102 个/分",
    });
  });

  it("shows blood oxygen as a percentage metric", () => {
    const insights = buildActivityInsights(
      detail("hiking", [
        sample(0, { bloodOxygenPct: 98 }),
        sample(5, { bloodOxygenPct: 96 }),
      ]),
    );

    const oxygen = insights.metrics.find((metric) => metric.key === "bloodOxygen")!;
    expect(oxygen.label).toBe("血氧");
    expect(oxygen.unit).toBe("%");
    expect(oxygen.summary).toBe("平均 97% · 最低 96%");
    expect(oxygen.formatValue(98)).toBe("98%");
    expect(insights.tiles.find((tile) => tile.key === "bloodOxygen")).toMatchObject({
      label: "平均血氧",
      value: "97",
      unit: "%",
      sub: "最低 96%",
    });
  });
});

describe("LTTB downsampling", () => {
  it("preserves endpoints and the requested length", () => {
    const data: ChartPoint[] = Array.from({ length: 100 }, (_, index) => ({
      x: index,
      tMs: index * 1000,
      y: Math.sin(index / 5) * 10 + index,
    }));
    const sampled = downsampleLttb(data, 20);
    expect(sampled).toHaveLength(20);
    expect(sampled[0]).toBe(data[0]);
    expect(sampled[sampled.length - 1]).toBe(data[data.length - 1]);
  });

  it("returns short series untouched", () => {
    const data = [
      { x: 0, y: 1 },
      { x: 1, y: 2 },
    ];
    expect(downsampleLttb(data, 20)).toBe(data);
  });
});
