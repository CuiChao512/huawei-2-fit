const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function shiftedDate(ms: number, offsetMin: number): Date {
  return new Date(ms + offsetMin * 60_000);
}

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}

export function formatLocalDate(ms: number, offsetMin: number, withWeekday = true): string {
  const date = shiftedDate(ms, offsetMin);
  const text = `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
  return withWeekday ? `${text} ${WEEKDAYS[date.getUTCDay()]}` : text;
}

export function formatLocalShortDate(ms: number, offsetMin: number): string {
  const date = shiftedDate(ms, offsetMin);
  return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日 ${WEEKDAYS[date.getUTCDay()]}`;
}

export function formatLocalTime(ms: number, offsetMin: number): string {
  const date = shiftedDate(ms, offsetMin);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

export function formatLocalDateTime(ms: number, offsetMin: number): string {
  return `${formatLocalDate(ms, offsetMin)} ${formatLocalTime(ms, offsetMin)}`;
}

export function formatSearchDate(ms: number, offsetMin: number): string {
  const date = shiftedDate(ms, offsetMin);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

export function formatDurationValue(ms: number): { value: string; unit: string } {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  if (hours > 0) {
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return { value: `${hours}:${pad(minutes)}:${pad(seconds)}`, unit: "" };
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return { value: `${minutes}:${pad(seconds)}`, unit: "" };
}

export function formatNumber(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("zh-CN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatDistanceAuto(meters: number | null): {
  value: string;
  unit: string;
  text: string;
} {
  if (meters === null || !Number.isFinite(meters) || meters < 0) {
    return { value: "—", unit: "", text: "—" };
  }
  if (meters >= 1000) {
    const km = meters / 1000;
    const digits = km >= 100 ? 1 : 2;
    const value = formatNumber(km, digits);
    return { value, unit: "km", text: `${value} km` };
  }
  const value = formatNumber(Math.round(meters), 0);
  return { value, unit: "m", text: `${value} m` };
}

export function formatCompactDistance(meters: number | null): string {
  return formatDistanceAuto(meters).text;
}

/** Formats seconds-per-distance as a running-style pace without the suffix. */
export function formatPaceValue(secondsPerUnit: number): string {
  if (!Number.isFinite(secondsPerUnit) || secondsPerUnit <= 0) return "—";
  const total = Math.round(secondsPerUnit);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}'${pad(seconds)}"`;
}

export function formatPace(secondsPerKm: number, unit = "/km"): string {
  const value = formatPaceValue(secondsPerKm);
  return value === "—" ? value : `${value}${unit}`;
}

export function formatSpeedKmh(metersPerSecond: number): string {
  if (!Number.isFinite(metersPerSecond) || metersPerSecond < 0) return "—";
  return formatNumber(metersPerSecond * 3.6, 1);
}

export function formatSpeed(metersPerSecond: number): string {
  return `${formatSpeedKmh(metersPerSecond)} km/h`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(secs)}`;
  return `${minutes}:${pad(secs)}`;
}

export function formatAxisClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) {
    return `${hours}:${pad(minutes)}`;
  }
  return `${minutes}:${pad(safe % 60)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${formatNumber(bytes / 1024 / 1024, 1)} MB`;
  if (bytes >= 1024) return `${formatNumber(bytes / 1024, 0)} KB`;
  return `${bytes} B`;
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function maxOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((current, value) => (value > current ? value : current));
}

export function minOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((current, value) => (value < current ? value : current));
}
