import type {
  ActivityDetail,
  ActivitySummary,
  ConvertReport,
  ImportReport,
  Sample,
  SportKey,
  TimeRange,
} from "../types";

interface DemoSpec {
  id: string;
  sportId: number;
  sportName: string;
  sportKey: SportKey;
  startMs: number;
  durationMs: number;
  distanceM: number;
  caloriesKcal: number;
  sourceFormat: string;
  samples: Sample[];
  pauses: TimeRange[];
  warnings: string[];
}

const OFFSET = 480;
const RUN_START = Date.UTC(2026, 11, 14, 23, 12);
const TREADMILL_START = Date.UTC(2026, 11, 14, 11, 28);
const RIDE_START = Date.UTC(2026, 11, 13, 0, 5);
const SWIM_START = Date.UTC(2026, 11, 10, 10, 40);

function buildRun(): DemoSpec {
  const durationMs = 51 * 60_000 + 40_000;
  const totalSeconds = durationMs / 1000;
  const samples: Sample[] = [];
  for (let second = 0; second <= totalSeconds; second += 2) {
    const progress = second / totalSeconds;
    const theta = progress * Math.PI * 2;
    const fade = second < 90 ? 0.86 + second / 640 : second > totalSeconds - 70 ? 0.9 : 1;
    const speed =
      (3.24 + 0.34 * Math.sin(theta * 7.6) + 0.14 * Math.sin(theta * 19)) * fade;
    samples.push({
      tMs: RUN_START + second * 1000,
      lat: 31.2186 + 0.0072 * Math.sin(theta) + 0.0013 * Math.sin(theta * 3 + 0.6) + progress * 0.0011,
      lon: 121.5452 + 0.0105 * Math.sin(theta * 0.92 + 0.35) + 0.002 * Math.cos(theta * 2) - progress * 0.0016,
      altitudeM: Number((9.8 + 3.4 * Math.sin(theta * 2.1) + 0.7 * Math.sin(theta * 7)).toFixed(1)),
      heartRate: Math.round(126 + progress * 21 + 5.5 * Math.sin(theta * 4.2) + 2 * Math.sin(theta * 11)),
      speedMps: Number(speed.toFixed(2)),
      cadence: Math.round(174 + 4 * Math.sin(theta * 8.1) + 1.5 * Math.sin(theta * 17)),
      distanceM: Number((progress * 10_000).toFixed(1)),
      groundContactTimeMs: null,
      verticalOscillationCm: null,
      verticalRatioPct: null,
      leftGroundContactBalancePct: null,
      verticalRatioEstimated: false,
      powerW: null,
      jumpSpeedPerMin: null,
      bloodOxygenPct: null,
    });
  }
  return {
    id: "demo-run",
    sportId: 4,
    sportName: "户外跑步",
    sportKey: "running",
    startMs: RUN_START,
    durationMs,
    distanceM: 10_000,
    caloriesKcal: 612,
    sourceFormat: "detailData",
    samples,
    pauses: [],
    warnings: [],
  };
}

function buildTreadmill(): DemoSpec {
  const durationMs = 30 * 60_000 + 12_000;
  const totalSeconds = durationMs / 1000;
  const samples: Sample[] = [];
  for (let second = 0; second <= totalSeconds; second += 2) {
    const progress = second / totalSeconds;
    const theta = progress * Math.PI * 2;
    const warmup = second < 120 ? 0.88 + second / 1000 : 1;
    samples.push({
      tMs: TREADMILL_START + second * 1000,
      lat: null,
      lon: null,
      altitudeM: null,
      heartRate: Math.round(132 + progress * 20 + 6 * Math.sin(theta * 5) + 1.8 * Math.sin(theta * 13)),
      speedMps: Number(((2.92 + 0.26 * Math.sin(theta * 6.4) + 0.1 * Math.sin(theta * 15)) * warmup).toFixed(2)),
      cadence: Math.round(171 + 5 * Math.sin(theta * 9) + 2 * Math.sin(theta * 18)),
      distanceM: Number((progress * 5_240).toFixed(1)),
      groundContactTimeMs: null,
      verticalOscillationCm: null,
      verticalRatioPct: null,
      leftGroundContactBalancePct: null,
      verticalRatioEstimated: false,
      powerW: null,
      jumpSpeedPerMin: null,
      bloodOxygenPct: null,
    });
  }
  return {
    id: "demo-treadmill",
    sportId: 101,
    sportName: "室内跑步",
    sportKey: "running",
    startMs: TREADMILL_START,
    durationMs,
    distanceM: 5_240,
    caloriesKcal: 342,
    sourceFormat: "attribute",
    samples,
    pauses: [],
    warnings: ["未找到 GPS 轨迹，将生成不含位置记录的 FIT 文件"],
  };
}

function buildRide(): DemoSpec {
  const durationMs = 84 * 60_000 + 10_000;
  const totalSeconds = durationMs / 1000;
  const samples: Sample[] = [];
  for (let second = 0; second <= totalSeconds; second += 3) {
    const progress = second / totalSeconds;
    const theta = progress * Math.PI * 2;
    const climb = Math.max(0, Math.sin(theta * 1.8 - 0.4));
    samples.push({
      tMs: RIDE_START + second * 1000,
      lat: 31.197 + 0.016 * Math.sin(theta) + 0.004 * Math.sin(theta * 3 + 0.5) + progress * 0.003,
      lon: 121.52 + 0.022 * Math.cos(theta) + 0.005 * Math.sin(theta * 2 + 0.7) - progress * 0.004,
      altitudeM: Number((18 + climb * 68 + 3.4 * Math.sin(theta * 9)).toFixed(1)),
      heartRate: Math.round(118 + progress * 23 + 8 * Math.sin(theta * 4.5) + climb * 7),
      speedMps: Number((6.45 + 1.3 * Math.sin(theta * 3.2) + 0.55 * Math.sin(theta * 7.4) - climb * 0.45).toFixed(2)),
      cadence: Math.round(84 + 5 * Math.sin(theta * 4) + 2 * Math.sin(theta * 10)),
      distanceM: Number((progress * 32_860).toFixed(1)),
      groundContactTimeMs: null,
      verticalOscillationCm: null,
      verticalRatioPct: null,
      leftGroundContactBalancePct: null,
      verticalRatioEstimated: false,
      powerW: null,
      jumpSpeedPerMin: null,
      bloodOxygenPct: null,
    });
  }
  return {
    id: "demo-ride",
    sportId: 3,
    sportName: "户外骑行",
    sportKey: "cycling",
    startMs: RIDE_START,
    durationMs,
    distanceM: 32_860,
    caloriesKcal: 918,
    sourceFormat: "attribute",
    samples,
    pauses: [{ startMs: RIDE_START + 2_200_000, endMs: RIDE_START + 2_260_000 }],
    warnings: ["以下原始数据未转换：swf × 12、p-f × 6"],
  };
}

function buildSwim(): DemoSpec {
  const durationMs = 42 * 60_000 + 15_000;
  const totalSeconds = durationMs / 1000;
  const samples: Sample[] = [];
  for (let second = 0; second <= totalSeconds; second += 2) {
    const progress = second / totalSeconds;
    const theta = progress * Math.PI * 2;
    samples.push({
      tMs: SWIM_START + second * 1000,
      lat: null,
      lon: null,
      altitudeM: null,
      heartRate: Math.round(116 + progress * 16 + 6 * Math.sin(theta * 6) + 2 * Math.sin(theta * 14)),
      speedMps: Number((0.62 + 0.06 * Math.sin(theta * 12) + 0.03 * Math.sin(theta * 3.5)).toFixed(2)),
      cadence: null,
      distanceM: Number((progress * 1_600).toFixed(1)),
      groundContactTimeMs: null,
      verticalOscillationCm: null,
      verticalRatioPct: null,
      leftGroundContactBalancePct: null,
      verticalRatioEstimated: false,
      powerW: null,
      jumpSpeedPerMin: null,
      bloodOxygenPct: null,
    });
  }
  return {
    id: "demo-swim",
    sportId: 262,
    sportName: "泳池游泳",
    sportKey: "swimming",
    startMs: SWIM_START,
    durationMs,
    distanceM: 1_600,
    caloriesKcal: 388,
    sourceFormat: "detailData",
    samples,
    pauses: [],
    warnings: [],
  };
}

let cached: { summaries: ActivitySummary[]; details: Map<string, ActivityDetail> } | null =
  null;

function buildDemo() {
  if (cached) return cached;
  const specs = [buildRun(), buildTreadmill(), buildRide(), buildSwim()];
  const details = new Map<string, ActivityDetail>();
  const summaries: ActivitySummary[] = [];
  for (const spec of specs) {
    const hasGps = spec.samples.some((sample) => sample.lat !== null && sample.lon !== null);
    const hasHeartRate = spec.samples.some((sample) => sample.heartRate !== null);
    const hasSpeed = spec.samples.some((sample) => sample.speedMps !== null);
    const hasAltitude = spec.samples.some((sample) => sample.altitudeM !== null);
    const hasCadence = spec.samples.some((sample) => sample.cadence !== null);
    const summary: ActivitySummary = {
      id: spec.id,
      sourcePath: `/demo/HUAWEI_HEALTH/Motion path detail data & description/motion path detail data.json`,
      sourceName: "motion path detail data.json",
      recordIndex: summaries.length,
      sourceFormat: spec.sourceFormat,
      sportId: spec.sportId,
      sportName: spec.sportName,
      sportKey: spec.sportKey,
      startMs: spec.startMs,
      utcOffsetMin: OFFSET,
      durationMs: spec.durationMs,
      elapsedMs: spec.durationMs,
      distanceM: spec.distanceM,
      caloriesKcal: spec.caloriesKcal,
      durationEstimated: false,
      distanceEstimated: false,
      hasGps,
      hasHeartRate,
      hasSpeed,
      hasAltitude,
      hasCadence,
      coordinateConverted: false,
      sampleCount: spec.samples.length,
      warningCount: spec.warnings.length,
      convertError: null,
    };
    details.set(spec.id, {
      ...summary,
      samples: spec.samples,
      pauses: spec.pauses,
      warnings: spec.warnings,
      splits: [],
      recoveryHeartRates: [],
      slopes: [],
    });
    summaries.push(summary);
  }
  summaries.sort((left, right) => right.startMs - left.startMs);
  cached = { summaries, details };
  return cached;
}

export function demoSummaries(): ActivitySummary[] {
  return buildDemo().summaries;
}

export function demoDetail(id: string): ActivityDetail | null {
  return buildDemo().details.get(id) ?? null;
}

export function demoImport(): ImportReport {
  const summaries = demoSummaries();
  return {
    activities: summaries,
    added: summaries.length,
    replaced: 0,
    filesScanned: 1,
    filesIgnored: 0,
    issues: [],
  };
}

export function demoConvert(ids: string[], outputDir: string): ConvertReport {
  const details = buildDemo().details;
  const items = ids.map((id) => {
    const detail = details.get(id);
    if (!detail) {
      return {
        id,
        sourceName: "—",
        sportName: "—",
        startMs: 0,
        utcOffsetMin: 0,
        success: false,
        path: null,
        error: "活动已不在当前库中",
      };
    }
    return {
      id,
      sourceName: detail.sourceName,
      sportName: detail.sportName,
      startMs: detail.startMs,
      utcOffsetMin: detail.utcOffsetMin,
      success: true,
      path: `${outputDir}/2026-12-15_${detail.id.replace("demo-", "")}.fit`,
      error: null,
    };
  });
  return {
    outputDir,
    succeeded: items.filter((item) => item.success).length,
    failed: items.filter((item) => !item.success).length,
    items,
  };
}
