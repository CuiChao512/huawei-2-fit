export type SportKey =
  | "running"
  | "cycling"
  | "walking"
  | "hiking"
  | "swimming"
  | "fitness"
  | "other";

export type ThemeMode = "light" | "dark";

export interface ActivitySummary {
  id: string;
  sourcePath: string;
  sourceName: string;
  recordIndex: number;
  sourceFormat: string;
  sportId: number;
  sportName: string;
  sportKey: SportKey;
  startMs: number;
  utcOffsetMin: number;
  durationMs: number;
  elapsedMs: number;
  distanceM: number | null;
  caloriesKcal: number | null;
  durationEstimated: boolean;
  distanceEstimated: boolean;
  hasGps: boolean;
  hasHeartRate: boolean;
  hasSpeed: boolean;
  hasAltitude: boolean;
  hasCadence: boolean;
  coordinateConverted: boolean;
  sampleCount: number;
  warningCount: number;
  convertError: string | null;
}

export interface Sample {
  tMs: number;
  lat: number | null;
  lon: number | null;
  altitudeM: number | null;
  heartRate: number | null;
  speedMps: number | null;
  cadence: number | null;
  distanceM: number | null;
  groundContactTimeMs: number | null;
  verticalOscillationCm: number | null;
  verticalRatioPct: number | null;
  leftGroundContactBalancePct: number | null;
  verticalRatioEstimated: boolean;
  powerW: number | null;
  jumpSpeedPerMin: number | null;
  bloodOxygenPct: number | null;
}

export interface TimeRange {
  startMs: number;
  endMs: number;
}

export interface ActivitySplit {
  index: number;
  distanceM: number;
  durationMs: number;
  paceSecPerKm: number | null;
  avgHeartRate: number | null;
  avgCadence: number | null;
  avgStrideLengthCm: number | null;
  ascentM: number | null;
  descentM: number | null;
}

export interface ActivitySlopeSegment {
  index: number;
  distanceM: number;
  durationMs: number;
  ascentM: number | null;
  gradePct: number | null;
  startDistanceM: number | null;
}

export interface RecoveryHeartRate {
  tMs: number;
  bpm: number;
}

export interface ActivityDetail extends ActivitySummary {
  samples: Sample[];
  pauses: TimeRange[];
  warnings: string[];
  splits: ActivitySplit[];
  recoveryHeartRates: RecoveryHeartRate[];
  slopes: ActivitySlopeSegment[];
}

export interface ImportIssue {
  path: string;
  reason: string;
}

export interface ImportReport {
  activities: ActivitySummary[];
  added: number;
  replaced: number;
  filesScanned: number;
  filesIgnored: number;
  issues: ImportIssue[];
}

export interface ConvertItem {
  id: string;
  sourceName: string;
  sportName: string;
  startMs: number;
  utcOffsetMin: number;
  success: boolean;
  path: string | null;
  error: string | null;
}

export interface ConvertReport {
  outputDir: string;
  succeeded: number;
  failed: number;
  items: ConvertItem[];
}

export interface ImportProgress {
  phase: string;
  done: number;
  total: number;
  current: string | null;
  activitiesFound: number;
}

export interface ConvertProgress {
  done: number;
  total: number;
  current: string | null;
}

export type ImportSummary = {
  added: number;
  replaced: number;
  filesScanned: number;
  filesIgnored: number;
  issueCount: number;
};
