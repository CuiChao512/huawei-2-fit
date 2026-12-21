"""Generate a small, synthetic Huawei-style motion export for manual testing.

No real health data is included. The output demonstrates both the legacy
`attribute` export format and the 2026 `detailData`/`summaryData` format.
"""
from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

TZ = timezone(timedelta(hours=8))
OUTPUT = Path(__file__).resolve().parent.parent / "examples" / "huawei-motion-sample.json"


def epoch_ms(year: int, month: int, day: int, hour: int, minute: int) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=TZ).timestamp() * 1000)


def run_hitrack(start_ms: int, duration_s: int) -> str:
    lines: list[str] = []
    for second in range(0, duration_s + 1, 2):
        progress = second / duration_s
        theta = progress * math.tau
        stamp = start_ms // 1000 + second
        lat = 31.2186 + 0.0032 * math.sin(theta) + 0.0007 * math.sin(theta * 3)
        lon = 121.5452 + 0.0044 * math.cos(theta) + 0.0008 * math.sin(theta * 2)
        lines.append(f"tp=lbs;k=0;lat={lat:.6f};lon={lon:.6f};alt=0;t={stamp};")
        lines.append(f"tp=h-r;k={stamp};v={round(126 + progress * 20 + 4 * math.sin(theta * 4))};")
        lines.append(f"tp=alt;k={stamp};v={10 + 3 * math.sin(theta * 2) + 0.4 * math.sin(theta * 6):.1f};")
        lines.append(f"tp=s-r;k={stamp};v={round(174 + 4 * math.sin(theta * 8))};")
    for k in range(0, duration_s - 4, 5):
        lines.append(f"tp=rs;k={k};v={27 + round(2 * math.sin(k / 22.0))};")
    return "\n".join(lines)


def ride_hitrack(start_ms: int, duration_s: int) -> str:
    lines: list[str] = []
    for second in range(0, duration_s + 1, 2):
        progress = second / duration_s
        theta = progress * math.tau
        stamp = start_ms // 1000 + second
        lat = 31.201 + 0.006 * math.sin(theta) + 0.0015 * math.sin(theta * 3 + 0.5)
        lon = 121.523 + 0.0075 * math.cos(theta) + 0.0018 * math.sin(theta * 2 + 0.6)
        lines.append(f"tp=lbs;k=0;lat={lat:.6f};lon={lon:.6f};alt=0;t={stamp};")
        lines.append(f"tp=h-r;k={stamp};v={round(120 + progress * 18 + 6 * math.sin(theta * 3))};")
        lines.append(f"tp=alt;k={stamp};v={18 + 22 * math.sin(theta * 1.5) + 2 * math.sin(theta * 7):.1f};")
        lines.append(f"tp=cad;k={stamp};v={round(84 + 4 * math.sin(theta * 4))};")
    for k in range(0, duration_s - 4, 5):
        lines.append(f"tp=rs;k={k};v={64 + round(7 * math.sin(k / 16.0))};")
    return "\n".join(lines)


def summary(total_time: int, distance: float, calories: float) -> dict[str, float | int]:
    return {
        "totalTime": total_time,
        "totalDistance": distance,
        "totalCalories": calories * 1000,
    }


def main() -> None:
    run_start = epoch_ms(2026, 12, 6, 7, 30)
    ride_start = epoch_ms(2026, 12, 7, 18, 15)
    run_summary = summary(240_000, 880.0, 65.0)
    ride_summary = summary(180_000, 1_350.0, 48.0)

    run_attribute = (
        "HW_EXT_TRACK_DETAIL@is"
        + run_hitrack(run_start, 240)
        + "&&HW_EXT_TRACK_SIMPLIFY@is"
        + json.dumps(run_summary, ensure_ascii=False, separators=(",", ":"))
    )
    payload = [
        {
            "sportType": 4,
            "startTime": run_start,
            "timeZone": "+0800",
            "attribute": run_attribute,
        },
        {
            "sportType": 3,
            "startTime": ride_start,
            "timeZone": "+0800",
            "detailData": ride_hitrack(ride_start, 180),
            "summaryData": json.dumps(ride_summary, ensure_ascii=False, separators=(",", ":")),
        },
    ]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT} ({OUTPUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
