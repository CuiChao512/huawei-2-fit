import { describe, expect, it } from "vitest";

import {
  formatAxisClock,
  formatClock,
  formatDistanceAuto,
  formatDuration,
  formatDurationValue,
  formatLocalDate,
  formatLocalDateTime,
  formatLocalTime,
  formatNumber,
  formatPace,
  formatPaceValue,
  formatSpeed,
  formatSpeedKmh,
} from "./format";

describe("activity formatting", () => {
  it("formats durations with and without an hour component", () => {
    expect(formatDuration(3_723_000)).toBe("1:02:03");
    expect(formatDuration(42 * 60_000 + 8_000)).toBe("42:08");
    expect(formatDurationValue(3_723_000)).toEqual({ value: "1:02:03", unit: "" });
  });

  it("formats pace and speed in human units", () => {
    expect(formatPaceValue(343)).toBe("5'43\"");
    expect(formatPaceValue(0)).toBe("—");
    expect(formatPace(343, "/100m")).toBe("5'43\"/100m");
    expect(formatSpeedKmh(3.5)).toBe("12.6");
    expect(formatSpeed(3.5)).toBe("12.6 km/h");
    expect(formatNumber(1234.56, 1)).toBe("1,234.6");
  });

  it("uses the export timezone instead of the browser timezone", () => {
    const utc = Date.UTC(2026, 11, 14, 23, 12);
    expect(formatLocalDateTime(utc, 480)).toBe("2026年12月15日 周二 07:12");
    expect(formatLocalDate(utc, 480, false)).toBe("2026年12月15日");
    expect(formatLocalTime(utc, 480)).toBe("07:12");
    expect(formatLocalDateTime(utc, -300)).toBe("2026年12月14日 周一 18:12");
  });

  it("formats distances and chart clocks", () => {
    expect(formatDistanceAuto(10_420)).toEqual({ value: "10.42", unit: "km", text: "10.42 km" });
    expect(formatDistanceAuto(875)).toEqual({ value: "875", unit: "m", text: "875 m" });
    expect(formatDistanceAuto(null).text).toBe("—");
    expect(formatClock(3100)).toBe("51:40");
    expect(formatClock(3723)).toBe("1:02:03");
    expect(formatAxisClock(3723)).toBe("1:02");
  });
});
