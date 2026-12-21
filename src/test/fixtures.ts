import type { ActivityDetail, ActivitySummary } from "../types";

export function makeSummary(
  id: string,
  overrides: Partial<ActivitySummary> = {},
): ActivitySummary {
  return {
    id,
    sourcePath: `/tmp/${id}.json`,
    sourceName: `${id}.json`,
    recordIndex: 0,
    sourceFormat: "attribute",
    sportId: 4,
    sportName: "户外跑步",
    sportKey: "running",
    startMs: Date.UTC(2026, 11, 14, 23, 12),
    utcOffsetMin: 480,
    durationMs: 3_100_000,
    elapsedMs: 3_100_000,
    distanceM: 10_000,
    caloriesKcal: 612,
    durationEstimated: false,
    distanceEstimated: false,
    hasGps: true,
    hasHeartRate: true,
    hasSpeed: true,
    hasAltitude: true,
    hasCadence: true,
    coordinateConverted: false,
    sampleCount: 1551,
    warningCount: 0,
    convertError: null,
    ...overrides,
  };
}

export function makeDetail(
  id = "a",
  overrides: Partial<ActivityDetail> = {},
): ActivityDetail {
  const summary = makeSummary(id, overrides);
  return {
    ...summary,
    samples: [
      {
        tMs: summary.startMs,
        lat: 31.23,
        lon: 121.47,
        altitudeM: 10,
        heartRate: 128,
        speedMps: 3.2,
        cadence: 176,
        distanceM: 0,
        groundContactTimeMs: null,
        verticalOscillationCm: null,
        verticalRatioPct: null,
        leftGroundContactBalancePct: null,
        verticalRatioEstimated: false,
        powerW: null,
        jumpSpeedPerMin: null,
        bloodOxygenPct: null,
      },
      {
        tMs: summary.startMs + 1000,
        lat: 31.231,
        lon: 121.471,
        altitudeM: 11,
        heartRate: 132,
        speedMps: 3.4,
        cadence: 178,
        distanceM: 3.3,
        groundContactTimeMs: null,
        verticalOscillationCm: null,
        verticalRatioPct: null,
        leftGroundContactBalancePct: null,
        verticalRatioEstimated: false,
        powerW: null,
        jumpSpeedPerMin: null,
        bloodOxygenPct: null,
      },
    ],
    pauses: [],
    warnings: [],
    splits: [],
    recoveryHeartRates: [],
    slopes: [],
    ...overrides,
  };
}
