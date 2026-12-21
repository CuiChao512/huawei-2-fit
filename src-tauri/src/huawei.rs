use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};
use walkdir::WalkDir;

use crate::geo;
use crate::model::{
    is_foot_sport, sport_spec, Activity, ActivitySlopeSegment, ActivitySplit, ActivitySummary,
    ImportIssue, RecoveryHeartRate, Sample, TimeRange,
};

const DAY_MS: i64 = 86_400_000;
const RECORD_START: &str = "HW_EXT_TRACK_DETAIL@is";
const RECORD_SPLIT: &str = "&&HW_EXT_TRACK_SIMPLIFY@is";
const MAX_GAP_MS: i64 = 30_000;

pub struct FileParse {
    pub activities: Vec<Activity>,
    pub problems: Vec<String>,
    pub recognized: usize,
}

/// Expands user-selected files and directories into a deterministic list of
/// JSON files, reporting unreadable inputs instead of aborting the batch.
pub fn collect_json_files(inputs: &[String]) -> (Vec<PathBuf>, Vec<ImportIssue>) {
    let mut files = BTreeSet::new();
    let mut issues = Vec::new();
    let mut scanned = BTreeSet::new();

    for input in inputs {
        let path = PathBuf::from(input);
        if !path.exists() {
            issues.push(ImportIssue {
                path: input.clone(),
                reason: "路径不存在".to_string(),
            });
            continue;
        }
        if path.is_file() {
            if has_json_extension(&path) {
                scanned.insert(canonical_or_original(&path));
            } else {
                issues.push(ImportIssue {
                    path: path.display().to_string(),
                    reason: "仅支持 .json 文件".to_string(),
                });
            }
            continue;
        }
        if !path.is_dir() {
            issues.push(ImportIssue {
                path: path.display().to_string(),
                reason: "不是文件或文件夹".to_string(),
            });
            continue;
        }

        let walker = WalkDir::new(&path)
            .follow_links(false)
            .into_iter()
            .filter_entry(|entry| {
                entry.depth() == 0 || !entry.file_name().to_string_lossy().starts_with('.')
            });
        for entry in walker {
            match entry {
                Ok(entry) if entry.file_type().is_file() && has_json_extension(entry.path()) => {
                    scanned.insert(canonical_or_original(entry.path()));
                }
                Ok(_) => {}
                Err(error) => {
                    let path = error
                        .path()
                        .map(|p| p.display().to_string())
                        .unwrap_or_else(|| path.display().to_string());
                    issues.push(ImportIssue {
                        path,
                        reason: format!("无法读取路径：{error}"),
                    });
                }
            }
        }
    }

    files.extend(scanned.iter().cloned());
    (files.into_iter().collect(), issues)
}

fn has_json_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
}

fn canonical_or_original(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

pub fn make_activity_id(canonical_path: &str, record_index: usize) -> String {
    let mut hasher = blake3::Hasher::new();
    hasher.update(canonical_path.as_bytes());
    hasher.update(&[0]);
    hasher.update(record_index.to_string().as_bytes());
    hasher.finalize().to_hex()[..16].to_string()
}

#[derive(Clone, Copy)]
struct Candidate<'a> {
    outer: &'a Map<String, Value>,
    parent: Option<&'a Map<String, Value>>,
}

fn is_activity_object(map: &Map<String, Value>) -> bool {
    map.get("attribute").is_some_and(Value::is_string)
        || (map.get("detailData").is_some_and(Value::is_string)
            && map
                .get("summaryData")
                .is_some_and(|value| value.is_string() || value.is_object()))
}

fn collect_candidates<'a>(value: &'a Value, output: &mut Vec<Candidate<'a>>) {
    match value {
        Value::Array(items) => {
            for item in items {
                collect_candidates(item, output);
            }
        }
        Value::Object(map) => {
            if let Some(Value::Array(items)) = map.get("motionPathData") {
                for item in items {
                    if let Value::Object(child) = item {
                        if is_activity_object(child) {
                            output.push(Candidate {
                                outer: child,
                                parent: Some(map),
                            });
                        }
                    }
                }
            } else if is_activity_object(map) {
                output.push(Candidate {
                    outer: map,
                    parent: None,
                });
            }
        }
        _ => {}
    }
}

pub fn parse_file(path: &Path) -> FileParse {
    let canonical = canonical_or_original(path);
    let source_path = canonical.display().to_string();
    let source_name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| source_path.clone());

    let text = match fs::read_to_string(&canonical) {
        Ok(text) => text,
        Err(error) => {
            return FileParse {
                activities: Vec::new(),
                problems: vec![format!("无法读取文件：{error}")],
                recognized: 0,
            }
        }
    };

    let root = match parse_json_lenient(&text) {
        Ok(value) => value,
        Err(reason) => {
            return FileParse {
                activities: Vec::new(),
                problems: vec![reason],
                recognized: 0,
            }
        }
    };

    let mut candidates = Vec::new();
    collect_candidates(&root, &mut candidates);
    let recognized = candidates.len();
    let mut activities = Vec::new();
    let mut problems = Vec::new();

    for (index, candidate) in candidates.iter().enumerate() {
        match build_activity(&source_path, &source_name, index, *candidate) {
            Ok(activity) => activities.push(activity),
            Err(reason) => problems.push(format!("第 {} 条运动记录：{reason}", index + 1)),
        }
    }

    FileParse {
        activities,
        problems,
        recognized,
    }
}

fn parse_json_lenient(text: &str) -> Result<Value, String> {
    let trimmed = text.trim_start_matches('\u{feff}').trim();
    match serde_json::from_str::<Value>(trimmed) {
        Ok(value) => Ok(value),
        Err(first_error) => {
            if let Some(cleaned) = clear_part_time_map(trimmed) {
                serde_json::from_str::<Value>(&cleaned)
                    .map_err(|_| format!("JSON 解析失败：{first_error}"))
            } else {
                Err(format!("JSON 解析失败：{first_error}"))
            }
        }
    }
}

/// Some Huawei exports contain unquoted keys inside "partTimeMap". That value
/// is not needed for activity conversion, so empty its object and retry.
fn clear_part_time_map(input: &str) -> Option<String> {
    const KEY: &str = "\"partTimeMap\"";
    let mut output = input.to_string();
    let mut search_from = 0usize;
    let mut changed = false;

    while let Some(relative) = output[search_from..].find(KEY) {
        let key_start = search_from + relative;
        let mut cursor = key_start + KEY.len();
        let bytes = output.as_bytes();
        while cursor < bytes.len() && bytes[cursor].is_ascii_whitespace() {
            cursor += 1;
        }
        if bytes.get(cursor) != Some(&b':') {
            search_from = cursor;
            continue;
        }
        cursor += 1;
        while cursor < bytes.len() && bytes[cursor].is_ascii_whitespace() {
            cursor += 1;
        }
        if bytes.get(cursor) != Some(&b'{') {
            search_from = cursor;
            continue;
        }
        let object_start = cursor;
        let object_end = matching_brace(&output, object_start)?;
        output.replace_range(object_start..=object_end, "{}");
        changed = true;
        search_from = object_start + 2;
    }

    changed.then_some(output)
}

fn matching_brace(input: &str, open_index: usize) -> Option<usize> {
    let bytes = input.as_bytes();
    let mut depth = 0usize;
    let mut in_string = false;
    let mut escaped = false;
    for (index, &byte) in bytes.iter().enumerate().skip(open_index) {
        if in_string {
            if escaped {
                escaped = false;
            } else if byte == b'\\' {
                escaped = true;
            } else if byte == b'"' {
                in_string = false;
            }
            continue;
        }
        match byte {
            b'"' => in_string = true,
            b'{' => depth += 1,
            b'}' => {
                depth = depth.checked_sub(1)?;
                if depth == 0 {
                    return Some(index);
                }
            }
            _ => {}
        }
    }
    None
}

fn build_activity(
    source_path: &str,
    source_name: &str,
    index: usize,
    candidate: Candidate<'_>,
) -> Result<Activity, String> {
    let outer = candidate.outer;
    let parent = candidate.parent;
    let mut warnings: Vec<String> = Vec::new();

    let (hitrack, detail_value, source_format) = extract_payload(outer)?;
    let detail = detail_value.as_ref().and_then(Value::as_object);

    let sources = [Some(outer), detail, parent];
    let coordinate_label = first_string(&sources, "coordinate");
    let normalized_coordinate = coordinate_label
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    let convert_gcj_coordinates = match normalized_coordinate.as_str() {
        "" | "(NULL)" | "NULL" | "GCJ02" | "GCJ-02" => true,
        "WGS84" | "WGS-84" => false,
        _ => {
            warnings.push(format!(
                "未识别的坐标系统 {}，坐标按原值保留",
                coordinate_label.as_deref().unwrap_or("")
            ));
            false
        }
    };
    let mut coordinate_converted = false;
    let sport_id = resolve_sport_id(outer, detail, parent);
    let spec = sport_spec(sport_id);
    if spec.key == "other" {
        warnings.push(format!("未识别的运动类型编号 {sport_id}，已按其他运动处理"));
    }

    let (utc_offset_min, offset_known) =
        match first_string(&sources, "timeZone").and_then(|value| parse_timezone(&value)) {
            Some(offset) => (offset, true),
            None => (0, false),
        };
    if !offset_known {
        warnings.push("未识别到时区信息，按 UTC 显示时间".to_string());
    }

    let start_field = first_number(&sources, "startTime")
        .filter(|value| *value > 0.0)
        .map(|value| value.round() as i64);
    let total_time = first_number(&sources, "totalTime").filter(|value| *value > 0.0);
    let end_time = first_number(&sources, "endTime")
        .filter(|value| *value > 0.0)
        .map(|value| value.round() as i64);

    let swim_totals = detail.and_then(swim_totals_from_detail);

    let hitrack_text = hitrack.unwrap_or_default();
    let raw_lines = parse_hitrack(hitrack_text);
    let splits = parse_splits(hitrack_text);
    let recovery_heart_rates = parse_recovery_heart_rates(hitrack_text);
    let slopes = parse_slope_segments(hitrack_text);
    let inferred_start = start_field.or_else(|| infer_start_from_raw(&raw_lines));
    let Some(start_ms) = inferred_start else {
        return Err("缺少开始时间，且记录中没有可用的绝对时间戳".to_string());
    };
    if start_field.is_none() {
        warnings.push("活动未提供开始时间，已使用最早记录时间".to_string());
    }

    let mut duration_ms = total_time.map(|value| value.round() as i64);
    if duration_ms.is_none() {
        if let Some(end) = end_time {
            if end > start_ms {
                duration_ms = Some(end - start_ms);
            }
        }
    }
    if duration_ms.is_none() {
        if let Some(swim) = swim_totals {
            if swim.duration_ms > 0 {
                duration_ms = Some(swim.duration_ms);
            }
        }
    }
    let declared_end = end_time.filter(|end| *end > start_ms);
    let end_hint = match (declared_end, duration_ms) {
        (Some(end), Some(duration)) => Some(end.max(start_ms + duration)),
        (Some(end), None) => Some(end),
        (None, Some(duration)) if duration > 0 => Some(start_ms + duration),
        _ => None,
    };

    let mut stats = ParseStats::default();
    let mut readings: Vec<Reading> = Vec::new();
    let mut locations: Vec<Location> = Vec::new();

    for raw in raw_lines {
        if let RawKind::Unknown(tag) = &raw.kind {
            *stats.unsupported.entry(tag.clone()).or_default() += 1;
            continue;
        }
        if matches!(&raw.kind, RawKind::SwimSwolf | RawKind::StrokeFrequency) {
            *stats.unsupported.entry(raw.tag.clone()).or_default() += 1;
            continue;
        }

        if matches!(&raw.kind, RawKind::Location) {
            let (Some(lat), Some(lon)) = (raw.lat, raw.lon) else {
                stats.invalid("位置记录缺少经纬度");
                continue;
            };
            if !(lat.is_finite()
                && lon.is_finite()
                && (-90.0..=90.0).contains(&lat)
                && (-180.0..=180.0).contains(&lon))
            {
                stats.invalid("位置记录超出经纬度范围");
                continue;
            }
            if is_pause_marker(lat, lon) {
                let time = match raw.t {
                    Some(0.0) => None,
                    Some(value) => resolve_timestamp(
                        value,
                        start_ms,
                        utc_offset_min,
                        end_hint,
                        TimeFlavor::Location,
                    ),
                    None => None,
                };
                locations.push(Location {
                    t_ms: time,
                    lat,
                    lon,
                    pause: true,
                });
                continue;
            }
            let Some(value) = raw.t else {
                stats.invalid("位置记录缺少时间");
                continue;
            };
            if value == 0.0 && lat.abs() < 1e-9 && lon.abs() < 1e-9 {
                continue;
            }
            let Some(time) = resolve_timestamp(
                value,
                start_ms,
                utc_offset_min,
                end_hint,
                TimeFlavor::Location,
            ) else {
                stats.invalid("位置记录的时间无法解析");
                continue;
            };
            locations.push(Location {
                t_ms: Some(time),
                lat,
                lon,
                pause: false,
            });
            continue;
        }

        let Some(value) = raw.t else {
            stats.invalid("记录缺少时间");
            continue;
        };
        let flavor = if matches!(&raw.kind, RawKind::Speed) {
            TimeFlavor::Speed
        } else {
            TimeFlavor::Reading
        };
        let Some(time) = resolve_timestamp(value, start_ms, utc_offset_min, end_hint, flavor)
        else {
            stats.invalid("记录的时间无法解析");
            continue;
        };
        let Some(numeric) = raw.v.filter(|value| value.is_finite()) else {
            stats.invalid("记录缺少数值");
            continue;
        };

        let reading = match raw.kind {
            RawKind::HeartRate => {
                if (20.0..=250.0).contains(&numeric) {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::HeartRate,
                        value: numeric.round(),
                    })
                } else {
                    stats.invalid("心率超出有效范围");
                    None
                }
            }
            RawKind::Altitude => {
                if (-1000.0..=10_000.0).contains(&numeric) {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::Altitude,
                        value: numeric,
                    })
                } else {
                    stats.invalid("海拔超出有效范围");
                    None
                }
            }
            RawKind::Speed => {
                let meters_per_second = numeric / 10.0;
                if numeric >= 0.0 && meters_per_second <= 100.0 {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::Speed,
                        value: meters_per_second,
                    })
                } else {
                    stats.invalid("速度超出有效范围");
                    None
                }
            }
            RawKind::Cadence => {
                if is_foot_sport(spec.key) || spec.key == "swimming" {
                    *stats.unsupported.entry("cad".to_string()).or_default() += 1;
                    None
                } else if (0.0..=300.0).contains(&numeric) {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::Cadence,
                        value: numeric,
                    })
                } else {
                    stats.invalid("踏频超出有效范围");
                    None
                }
            }
            RawKind::StepRate => {
                if is_foot_sport(spec.key) && (0.0..=300.0).contains(&numeric) {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::Cadence,
                        value: numeric,
                    })
                } else if !is_foot_sport(spec.key) {
                    *stats.unsupported.entry("s-r".to_string()).or_default() += 1;
                    None
                } else {
                    stats.invalid("步频超出有效范围");
                    None
                }
            }
            RawKind::GroundContactTime => {
                if numeric > 0.0 && numeric <= 5000.0 {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::GroundContactTime,
                        value: numeric,
                    })
                } else if numeric > 0.0 {
                    stats.invalid("触地时间超出有效范围");
                    None
                } else {
                    None
                }
            }
            RawKind::VerticalOscillation => {
                if numeric > 0.0 && numeric <= 25.6 {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::VerticalOscillation,
                        value: numeric,
                    })
                } else if numeric > 0.0 {
                    stats.invalid("垂直振幅超出有效范围");
                    None
                } else {
                    None
                }
            }
            RawKind::GroundContactBalance => {
                if numeric > 0.0 && numeric <= 100.0 {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::GroundContactBalance,
                        value: numeric,
                    })
                } else if numeric > 0.0 {
                    stats.invalid("左右触地平衡超出有效范围");
                    None
                } else {
                    None
                }
            }
            RawKind::VerticalRatio => {
                if numeric > 0.0 && numeric <= 100.0 {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::VerticalRatio,
                        value: numeric,
                    })
                } else if numeric > 0.0 {
                    stats.invalid("垂直步幅比超出有效范围");
                    None
                } else {
                    None
                }
            }
            RawKind::Power => {
                if (0.0..=5000.0).contains(&numeric) {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::Power,
                        value: numeric,
                    })
                } else {
                    stats.invalid("功率超出有效范围");
                    None
                }
            }
            RawKind::JumpSpeed => {
                if (0.0..=600.0).contains(&numeric) {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::JumpSpeed,
                        value: numeric,
                    })
                } else {
                    stats.invalid("跳绳速度超出有效范围");
                    None
                }
            }
            RawKind::BloodOxygen => {
                if (1.0..=100.0).contains(&numeric) {
                    Some(Reading {
                        t_ms: time,
                        kind: ReadingKind::BloodOxygen,
                        value: numeric,
                    })
                } else {
                    stats.invalid("血氧超出有效范围");
                    None
                }
            }
            _ => None,
        };
        if let Some(reading) = reading {
            readings.push(reading);
        }
    }

    // Determine the activity end: prefer exported totals, otherwise infer it
    // from the timestamped records.
    let (end_ms, from_records) = if let Some(end) = end_hint {
        (end, false)
    } else {
        let mut latest = start_ms;
        for reading in &readings {
            if reading.t_ms >= start_ms && reading.t_ms <= start_ms + 7 * DAY_MS {
                latest = latest.max(reading.t_ms);
            }
        }
        for location in &locations {
            if let Some(time) = location.t_ms {
                if time >= start_ms && time <= start_ms + 7 * DAY_MS {
                    latest = latest.max(time);
                }
            }
        }
        if latest <= start_ms {
            return Err("无法确定有效的活动时长".to_string());
        }
        (latest, true)
    };
    let duration_estimated = from_records;
    let filter_end_ms = end_ms.saturating_add(5_000);
    let mut accepted_end_ms = end_ms;

    // Filter to the activity window and merge all readings into one timeline.
    let mut samples: BTreeMap<i64, Sample> = BTreeMap::new();
    let mut dropped_outside = 0usize;
    for reading in readings {
        if reading.t_ms < start_ms || reading.t_ms > filter_end_ms {
            dropped_outside += 1;
            continue;
        }
        accepted_end_ms = accepted_end_ms.max(reading.t_ms);
        let sample = samples.entry(reading.t_ms).or_insert_with(|| Sample {
            t_ms: reading.t_ms,
            ..Sample::default()
        });
        match reading.kind {
            ReadingKind::HeartRate => sample.heart_rate = Some(reading.value.round() as u16),
            ReadingKind::Altitude => sample.altitude_m = Some(reading.value),
            ReadingKind::Speed => sample.speed_mps = Some(reading.value),
            ReadingKind::Cadence => sample.cadence = Some(reading.value),
            ReadingKind::GroundContactTime => sample.ground_contact_time_ms = Some(reading.value),
            ReadingKind::VerticalOscillation => {
                sample.vertical_oscillation_cm = Some(reading.value)
            }
            ReadingKind::GroundContactBalance => {
                sample.left_ground_contact_balance_pct = Some(reading.value)
            }
            ReadingKind::VerticalRatio => sample.vertical_ratio_pct = Some(reading.value),
            ReadingKind::Power => sample.power_w = Some(reading.value),
            ReadingKind::JumpSpeed => sample.jump_speed_per_min = Some(reading.value),
            ReadingKind::BloodOxygen => sample.blood_oxygen_pct = Some(reading.value),
        }
    }

    let mut pause_events: Vec<(i64, bool)> = Vec::new();
    for location in locations {
        let time = location.t_ms.unwrap_or(end_ms);
        if time < start_ms || time > filter_end_ms {
            if !location.pause {
                dropped_outside += 1;
            }
            continue;
        }
        if location.pause {
            pause_events.push((time, true));
        } else {
            accepted_end_ms = accepted_end_ms.max(time);
            pause_events.push((time, false));
            let (lat, lon) =
                if convert_gcj_coordinates && geo::is_in_china(location.lat, location.lon) {
                    coordinate_converted = true;
                    geo::gcj02_to_wgs84(location.lat, location.lon)
                } else {
                    (location.lat, location.lon)
                };
            let sample = samples.entry(time).or_insert_with(|| Sample {
                t_ms: time,
                ..Sample::default()
            });
            sample.lat = Some(lat);
            sample.lon = Some(lon);
        }
    }
    pause_events.sort_by_key(|(time, pause)| (*time, *pause));
    let end_ms = accepted_end_ms;
    let elapsed_ms = (end_ms - start_ms).max(0);
    let duration_ms = duration_ms.unwrap_or(elapsed_ms);

    let mut pauses: Vec<TimeRange> = Vec::new();
    let mut pause_start: Option<i64> = None;
    for (time, is_pause) in pause_events {
        if is_pause {
            if pause_start.is_none() && time < end_ms {
                pause_start = Some(time.max(start_ms));
            }
        } else if let Some(active) = pause_start.take() {
            if time > active {
                push_pause(&mut pauses, active, time.min(end_ms));
            }
        }
    }
    if let Some(active) = pause_start {
        if end_ms > active {
            push_pause(&mut pauses, active, end_ms);
        }
    }

    let mut samples: Vec<Sample> = samples.into_values().collect();
    // A zero cadence reading is valid (for example during a rest stop) when
    // the activity also has movement samples. If a device reports only zero
    // cadence, it has no usable cadence data: hide the empty series instead
    // of presenting a misleading zero average.
    if !samples
        .iter()
        .any(|sample| sample.cadence.is_some_and(|value| value > 0.0))
    {
        for sample in &mut samples {
            sample.cadence = None;
        }
    }
    if !samples
        .iter()
        .any(|sample| sample.power_w.is_some_and(|value| value > 0.0))
    {
        for sample in &mut samples {
            sample.power_w = None;
        }
    }
    if !samples
        .iter()
        .any(|sample| sample.jump_speed_per_min.is_some_and(|value| value > 0.0))
    {
        for sample in &mut samples {
            sample.jump_speed_per_min = None;
        }
    }
    samples.retain(sample_has_measurement);

    // The export currently leaves vertical-ratio samples at -1. When it is
    // missing, derive it from vertical oscillation and step length at the
    // same instant and keep the derived state explicit for the UI and notes.
    for sample in &mut samples {
        if sample.vertical_ratio_pct.is_some() {
            continue;
        }
        let (Some(vertical_oscillation_cm), Some(speed_mps), Some(cadence)) = (
            sample.vertical_oscillation_cm,
            sample.speed_mps,
            sample.cadence,
        ) else {
            continue;
        };
        if vertical_oscillation_cm <= 0.0 || speed_mps <= 0.0 || cadence <= 0.0 {
            continue;
        }
        let step_length_cm = speed_mps * 60.0 / cadence * 100.0;
        let vertical_ratio_pct = vertical_oscillation_cm / step_length_cm * 100.0;
        if vertical_ratio_pct.is_finite() && (0.0..=100.0).contains(&vertical_ratio_pct) {
            sample.vertical_ratio_pct = Some(vertical_ratio_pct);
            sample.vertical_ratio_estimated = true;
        }
    }
    let summary_distance = first_number(&sources, "totalDistance")
        .filter(|value| value.is_finite() && *value > 0.0)
        .or_else(|| {
            swim_totals
                .map(|swim| swim.distance_m)
                .filter(|value| *value > 0.0)
        });
    let (distance_m, distance_estimated) =
        compute_distance(&mut samples, &pauses, summary_distance);
    let calories = first_number(&sources, "totalCalories")
        .filter(|value| value.is_finite() && *value > 0.0)
        .map(|value| value / 1000.0)
        .filter(|value| *value <= 50_000.0);

    let has_gps = samples.iter().any(|sample| sample.lat.is_some());
    let has_heart_rate = samples.iter().any(|sample| sample.heart_rate.is_some());
    let has_speed = samples.iter().any(|sample| sample.speed_mps.is_some());
    let has_altitude = samples.iter().any(|sample| sample.altitude_m.is_some());
    let has_cadence = samples.iter().any(|sample| sample.cadence.is_some());

    if dropped_outside > 0 {
        warnings.push(format!("已忽略 {dropped_outside} 条超出活动时间范围的记录"));
    }
    for (label, count) in stats.invalid {
        warnings.push(format!("已忽略 {count} 条{label}"));
    }
    if !stats.unsupported.is_empty() {
        let summary = stats
            .unsupported
            .iter()
            .map(|(tag, count)| format!("{tag} × {count}"))
            .collect::<Vec<_>>()
            .join("、");
        warnings.push(format!("以下原始数据未转换：{summary}"));
    }
    if samples.is_empty() {
        warnings.push("未找到可用的采样记录，将生成仅含摘要的 FIT 文件".to_string());
    }

    let mut convert_error = None;
    let start_seconds = start_ms.div_euclid(1000);
    let end_seconds = end_ms.div_euclid(1000);
    if start_ms < 0
        || end_ms <= start_ms
        || u64::try_from(start_seconds)
            .ok()
            .and_then(rustyfit::profile::typedef::DateTime::new)
            .is_none()
        || u64::try_from(end_seconds)
            .ok()
            .and_then(rustyfit::profile::typedef::DateTime::new)
            .is_none()
    {
        convert_error = Some("活动时间超出 FIT 文件支持的范围".to_string());
    }

    let summary = ActivitySummary {
        id: make_activity_id(source_path, index),
        source_path: source_path.to_string(),
        source_name: source_name.to_string(),
        record_index: index,
        source_format: source_format.to_string(),
        sport_id,
        sport_name: spec.name.to_string(),
        sport_key: spec.key.to_string(),
        start_ms,
        utc_offset_min,
        duration_ms,
        elapsed_ms,
        distance_m,
        calories_kcal: calories,
        duration_estimated,
        distance_estimated,
        has_gps,
        has_heart_rate,
        has_speed,
        has_altitude,
        has_cadence,
        coordinate_converted,
        sample_count: samples.len(),
        warning_count: warnings.len(),
        convert_error,
    };

    Ok(Activity {
        summary,
        samples,
        pauses,
        warnings,
        splits,
        recovery_heart_rates,
        slopes,
    })
}

fn extract_payload(
    outer: &Map<String, Value>,
) -> Result<(Option<&str>, Option<Value>, &'static str), String> {
    if let Some(attribute) = outer.get("attribute").and_then(Value::as_str) {
        let stripped = attribute.strip_prefix(RECORD_START).unwrap_or(attribute);
        let (hitrack, summary_text) = match stripped.find(RECORD_SPLIT) {
            Some(position) => (
                &stripped[..position],
                Some(&stripped[position + RECORD_SPLIT.len()..]),
            ),
            None => (stripped, None),
        };
        let detail = match summary_text {
            Some(text) => Some(parse_json_lenient(text)?),
            None => None,
        };
        return Ok((Some(hitrack), detail, "attribute"));
    }
    if let Some(detail_data) = outer.get("detailData").and_then(Value::as_str) {
        if let Some(summary_data) = outer.get("summaryData") {
            let detail = match summary_data {
                Value::String(text) => parse_json_lenient(text)?,
                Value::Object(_) => summary_data.clone(),
                _ => return Err("summaryData 不是有效的 JSON".to_string()),
            };
            return Ok((Some(detail_data), Some(detail), "detailData"));
        }
    }
    Err("缺少可解析的运动数据".to_string())
}

fn first_number(sources: &[Option<&Map<String, Value>>], key: &str) -> Option<f64> {
    for source in sources.iter().flatten() {
        if let Some(value) = source.get(key) {
            if let Some(number) = value_as_f64(value) {
                return Some(number);
            }
        }
    }
    None
}

/// Resolves the coarse sport id used by the app across Huawei export formats.
///
/// The 2026 export names the detailed sport code `sportType` inside
/// `summaryData`, while its top-level `subType` contains the coarse id used by
/// older exports and by `sport_spec`. Prefer the top-level value so detailed
/// ids such as 258 (running) are not mistaken for unknown sports.
fn resolve_sport_id(
    outer: &Map<String, Value>,
    detail: Option<&Map<String, Value>>,
    parent: Option<&Map<String, Value>>,
) -> i32 {
    if let Some(value) = first_number(&[Some(outer)], "sportType") {
        return value.round() as i32;
    }
    if detail.is_some() {
        if let Some(value) = first_number(&[Some(outer)], "subType") {
            return value.round() as i32;
        }
    }
    first_number(&[detail, parent], "sportType")
        .map(|value| normalize_summary_sport_id(value.round() as i32))
        .unwrap_or(0)
}

/// Maps detailed sport ids from the 2026 `summaryData.sportType` field to the
/// coarse ids understood by `sport_spec()`. The values come from Huawei's
/// export field description (with 257 observed in a real export).
fn normalize_summary_sport_id(id: i32) -> i32 {
    match id {
        257 => 5,   // outdoor walking
        258 => 4,   // outdoor running
        259 => 3,   // outdoor cycling
        260 => 2,   // mountaineering
        262 => 102, // pool swimming
        264 => 101, // indoor running
        265 => 103, // indoor cycling
        266 => 104, // open-water swimming
        273 => 111, // elliptical trainer
        279 => 117, // free weights
        280 => 118, // trail running
        281 => 281, // indoor walking
        282 => 282, // hiking
        _ => id,
    }
}

fn first_string(sources: &[Option<&Map<String, Value>>], key: &str) -> Option<String> {
    for source in sources.iter().flatten() {
        if let Some(value) = source.get(key) {
            if let Some(text) = value.as_str() {
                return Some(text.to_string());
            }
        }
    }
    None
}

fn value_as_f64(value: &Value) -> Option<f64> {
    match value {
        Value::Number(number) => number.as_f64().filter(|number| number.is_finite()),
        Value::String(text) => text
            .trim()
            .parse::<f64>()
            .ok()
            .filter(|number| number.is_finite()),
        _ => None,
    }
}

fn parse_timezone(value: &str) -> Option<i32> {
    let mut text = value.trim();
    for prefix in ["GMT", "UTC", "UT"] {
        if let Some(rest) = text.strip_prefix(prefix) {
            text = rest.trim();
            break;
        }
    }
    let bytes = text.as_bytes();
    if bytes.len() < 2 {
        return None;
    }
    let sign = match bytes[0] {
        b'+' => 1,
        b'-' => -1,
        _ => return None,
    };
    let digits: String = text[1..]
        .chars()
        .filter(|character| *character != ':')
        .collect();
    let (hours, minutes) = match digits.len() {
        1 | 2 => (digits.parse::<i32>().ok()?, 0),
        4 => (
            digits[0..2].parse::<i32>().ok()?,
            digits[2..4].parse::<i32>().ok()?,
        ),
        _ => return None,
    };
    if hours > 14 || minutes > 59 {
        return None;
    }
    Some(sign * (hours * 60 + minutes))
}

fn parse_splits(text: &str) -> Vec<ActivitySplit> {
    let mut splits = Vec::new();
    for line in text.lines() {
        let Some(rest) = line.trim().strip_prefix("tp=sec;") else {
            continue;
        };
        let mut fields: BTreeMap<&str, &str> = BTreeMap::new();
        for token in rest.split(';') {
            if let Some((key, value)) = token.split_once('=') {
                fields.insert(key.trim(), value.trim());
            }
        }
        let number = |key: &str| -> Option<f64> {
            fields
                .get(key)
                .and_then(|text| text.parse::<f64>().ok())
                .filter(|value| value.is_finite())
        };
        let (Some(index), Some(distance_cm), Some(duration_seconds)) =
            (number("sn"), number("sd"), number("st"))
        else {
            continue;
        };
        if !(1.0..=100_000.0).contains(&index) || distance_cm <= 0.0 || duration_seconds <= 0.0 {
            continue;
        }
        splits.push(ActivitySplit {
            index: index.round() as u32,
            distance_m: distance_cm / 100.0,
            duration_ms: (duration_seconds * 1000.0).round() as i64,
            pace_sec_per_km: number("sp").filter(|value| *value > 0.0),
            avg_heart_rate: number("shr")
                .filter(|value| (1.0..=250.0).contains(value))
                .map(|value| value.round() as u16),
            avg_cadence: number("sc").filter(|value| (0.0..=300.0).contains(value)),
            avg_stride_length_cm: number("ssl").filter(|value| *value > 0.0),
            ascent_m: number("str")
                .filter(|value| *value >= 0.0)
                .map(|value| value / 100.0),
            descent_m: number("std")
                .filter(|value| *value >= 0.0)
                .map(|value| value / 100.0),
        });
    }
    splits.sort_by_key(|split| split.index);
    splits
}

fn parse_recovery_heart_rates(text: &str) -> Vec<RecoveryHeartRate> {
    let mut points = Vec::new();
    for line in text.lines() {
        let Some(rest) = line.trim().strip_prefix("tp=r-r-h;") else {
            continue;
        };
        let mut fields: BTreeMap<&str, &str> = BTreeMap::new();
        for token in rest.split(';') {
            if let Some((key, value)) = token.split_once('=') {
                fields.insert(key.trim(), value.trim());
            }
        }
        let Some(bpm) = fields
            .get("v")
            .and_then(|value| value.parse::<f64>().ok())
            .filter(|value| (1.0..=254.0).contains(value))
        else {
            continue;
        };
        let Some(t_ms) = fields
            .get("k")
            .and_then(|value| value.parse::<f64>().ok())
            .and_then(absolute_ms)
        else {
            continue;
        };
        points.push(RecoveryHeartRate {
            t_ms,
            bpm: bpm.round() as u16,
        });
    }
    points.sort_by_key(|point| point.t_ms);
    points
}

fn parse_slope_segments(text: &str) -> Vec<ActivitySlopeSegment> {
    let mut slopes = Vec::new();
    for line in text.lines() {
        let Some(rest) = line.trim().strip_prefix("tp=slop;") else {
            continue;
        };
        let mut fields: BTreeMap<&str, &str> = BTreeMap::new();
        for token in rest.split(';') {
            if let Some((key, value)) = token.split_once('=') {
                fields.insert(key.trim(), value.trim());
            }
        }
        let number = |key: &str| -> Option<f64> {
            fields
                .get(key)
                .and_then(|text| text.parse::<f64>().ok())
                .filter(|value| value.is_finite())
        };
        let (Some(index), Some(distance_m), Some(duration_ms)) =
            (number("no"), number("dist"), number("ct"))
        else {
            continue;
        };
        if !(1.0..=100_000.0).contains(&index) || distance_m <= 0.0 || duration_ms <= 0.0 {
            continue;
        }
        slopes.push(ActivitySlopeSegment {
            index: index.round() as u32,
            distance_m,
            duration_ms: duration_ms.round() as i64,
            ascent_m: number("asc").filter(|value| *value >= 0.0),
            grade_pct: number("gd").filter(|value| (-100.0..=100.0).contains(value)),
            start_distance_m: number("sd").filter(|value| *value >= 0.0),
        });
    }
    slopes.sort_by_key(|slope| slope.index);
    slopes
}

fn parse_hitrack(text: &str) -> Vec<RawLine> {
    let mut lines = Vec::new();
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let mut fields: BTreeMap<&str, &str> = BTreeMap::new();
        let mut tokens = line.split(';').filter(|token| !token.trim().is_empty());
        let Some(first) = tokens.next() else {
            continue;
        };
        let tag = first
            .trim()
            .strip_prefix("tp=")
            .unwrap_or(first.trim())
            .to_string();
        for token in tokens {
            if let Some((key, value)) = token.split_once('=') {
                fields.insert(key.trim(), value.trim());
            }
        }
        // These are summary-level structures handled separately below. They
        // are not per-sample readings: pace maps/splits are consumed as
        // structured summaries, and recovery heart rate is stored outside the
        // activity window.
        if matches!(
            tag.as_str(),
            "p-m" | "b-p-m" | "pm2" | "bpm2" | "sec" | "r-r-h" | "slop"
        ) {
            continue;
        }
        let number = |key: &str| -> Option<f64> {
            fields
                .get(key)
                .and_then(|text| text.parse::<f64>().ok())
                .filter(|value| value.is_finite())
        };
        if tag == "i-h-r" && number("v").is_some_and(|value| value < 0.0) {
            continue;
        }
        if tag == "rp" {
            // One running-posture line carries several measurements at the
            // same elapsed-time timestamp. Split them into normal RawLines so
            // they merge into samples like the other per-second streams.
            for (field, kind) in [
                ("gct", RawKind::GroundContactTime),
                ("vo", RawKind::VerticalOscillation),
                ("gtb", RawKind::GroundContactBalance),
                ("vr", RawKind::VerticalRatio),
            ] {
                if let Some(value) = number(field) {
                    lines.push(RawLine {
                        kind,
                        tag: tag.clone(),
                        t: number("k"),
                        v: Some(value),
                        lat: None,
                        lon: None,
                    });
                }
            }
            continue;
        }
        let kind = match tag.as_str() {
            "lbs" => RawKind::Location,
            "h-r" => RawKind::HeartRate,
            "alt" | "alti" => RawKind::Altitude,
            "rs" => RawKind::Speed,
            "cad" => RawKind::Cadence,
            "s-r" => RawKind::StepRate,
            "pow" => RawKind::Power,
            "scp" => RawKind::JumpSpeed,
            "spo2" => RawKind::BloodOxygen,
            "swf" => RawKind::SwimSwolf,
            "p-f" => RawKind::StrokeFrequency,
            _ => RawKind::Unknown(tag.clone()),
        };
        let is_location = matches!(&kind, RawKind::Location);
        let (t, v) = if is_location {
            (number("t"), None)
        } else {
            (number("k"), number("v"))
        };
        lines.push(RawLine {
            kind,
            tag,
            t,
            v,
            lat: number("lat"),
            lon: number("lon"),
        });
    }
    lines
}

fn infer_start_from_raw(raw: &[RawLine]) -> Option<i64> {
    raw.iter()
        .filter_map(|line| line.t.and_then(absolute_ms))
        .min()
}

fn absolute_ms(value: f64) -> Option<i64> {
    if !value.is_finite() || value < 0.0 {
        return None;
    }
    if value >= 1e14 {
        Some((value / 1000.0).round() as i64)
    } else if value >= 1e11 {
        Some(value.round() as i64)
    } else if value >= 1e8 {
        Some((value * 1000.0).round() as i64)
    } else {
        None
    }
}

fn resolve_timestamp(
    value: f64,
    start_ms: i64,
    offset_min: i32,
    end_hint: Option<i64>,
    flavor: TimeFlavor,
) -> Option<i64> {
    if !value.is_finite() || value < 0.0 {
        return None;
    }
    if let Some(absolute) = absolute_ms(value) {
        return Some(absolute);
    }
    let relative_ms = (value * 1000.0).round() as i64;
    if matches!(flavor, TimeFlavor::Speed) {
        return Some(start_ms + relative_ms + 5_000);
    }
    let offset_ms = i64::from(offset_min) * 60_000;
    let local_midnight = (start_ms + offset_ms).div_euclid(DAY_MS) * DAY_MS - offset_ms;
    let utc_midnight = start_ms.div_euclid(DAY_MS) * DAY_MS;
    let candidates = match flavor {
        TimeFlavor::Location => [
            local_midnight + relative_ms,
            utc_midnight + relative_ms,
            start_ms + relative_ms,
        ],
        _ => [
            start_ms + relative_ms,
            local_midnight + relative_ms,
            utc_midnight + relative_ms,
        ],
    };
    if let Some(end) = end_hint {
        for candidate in candidates {
            if candidate >= start_ms - 60_000 && candidate <= end + 60_000 {
                return Some(candidate);
            }
        }
    }
    Some(candidates[0])
}

fn is_pause_marker(lat: f64, lon: f64) -> bool {
    (lat - 90.0).abs() < 1e-9 && (lon + 80.0).abs() < 1e-9
}

#[derive(Default)]
struct ParseStats {
    invalid: BTreeMap<&'static str, usize>,
    unsupported: BTreeMap<String, usize>,
}

impl ParseStats {
    fn invalid(&mut self, label: &'static str) {
        *self.invalid.entry(label).or_default() += 1;
    }
}

#[derive(Clone)]
struct RawLine {
    kind: RawKind,
    tag: String,
    t: Option<f64>,
    v: Option<f64>,
    lat: Option<f64>,
    lon: Option<f64>,
}

#[derive(Clone, PartialEq)]
enum RawKind {
    Location,
    HeartRate,
    Altitude,
    Speed,
    Cadence,
    StepRate,
    GroundContactTime,
    VerticalOscillation,
    GroundContactBalance,
    VerticalRatio,
    Power,
    JumpSpeed,
    BloodOxygen,
    SwimSwolf,
    StrokeFrequency,
    Unknown(String),
}

#[derive(Clone, Copy)]
enum TimeFlavor {
    Location,
    Speed,
    Reading,
}

struct Reading {
    t_ms: i64,
    kind: ReadingKind,
    value: f64,
}

enum ReadingKind {
    HeartRate,
    Altitude,
    Speed,
    Cadence,
    GroundContactTime,
    VerticalOscillation,
    GroundContactBalance,
    VerticalRatio,
    Power,
    JumpSpeed,
    BloodOxygen,
}

struct Location {
    t_ms: Option<i64>,
    lat: f64,
    lon: f64,
    pause: bool,
}

#[derive(Clone, Copy)]
struct SwimTotals {
    distance_m: f64,
    duration_ms: i64,
}

fn swim_totals_from_detail(detail: &Map<String, Value>) -> Option<SwimTotals> {
    let segments = detail.get("mSwimSegments")?.as_array()?;
    if segments.is_empty() {
        return None;
    }
    let mut distance = 0.0;
    let mut duration_seconds = 0.0;
    for segment in segments {
        let Some(segment) = segment.as_object() else {
            continue;
        };
        distance += segment
            .get("mDistance")
            .and_then(value_as_f64)
            .unwrap_or(0.0)
            .max(0.0);
        duration_seconds += segment
            .get("mDuration")
            .and_then(value_as_f64)
            .unwrap_or(0.0)
            .max(0.0);
    }
    Some(SwimTotals {
        distance_m: distance,
        duration_ms: (duration_seconds * 1000.0).round() as i64,
    })
}

fn push_pause(pauses: &mut Vec<TimeRange>, start_ms: i64, end_ms: i64) {
    if end_ms <= start_ms {
        return;
    }
    if let Some(last) = pauses.last_mut() {
        if start_ms <= last.end_ms {
            last.end_ms = last.end_ms.max(end_ms);
            return;
        }
    }
    pauses.push(TimeRange { start_ms, end_ms });
}

fn compute_distance(
    samples: &mut [Sample],
    pauses: &[TimeRange],
    summary_distance: Option<f64>,
) -> (Option<f64>, bool) {
    #[derive(Clone, Copy)]
    struct Anchor {
        t_ms: i64,
        lat: Option<f64>,
        lon: Option<f64>,
    }

    let mut cumulative = 0.0;
    let mut anchor: Option<Anchor> = None;
    let mut track = vec![0.0_f64; samples.len()];

    for (index, sample) in samples.iter().enumerate() {
        if is_paused(pauses, sample.t_ms) {
            anchor = None;
            track[index] = cumulative;
            continue;
        }

        if let Some(previous) = anchor {
            let gap = sample.t_ms - previous.t_ms;
            if gap > 0 && gap <= MAX_GAP_MS && !overlaps_pause(pauses, previous.t_ms, sample.t_ms) {
                let added = match (previous.lat, previous.lon, sample.lat, sample.lon) {
                    (Some(lat1), Some(lon1), Some(lat2), Some(lon2)) => {
                        Some(haversine_m(lat1, lon1, lat2, lon2))
                    }
                    _ => sample
                        .speed_mps
                        .filter(|speed| speed.is_finite() && *speed >= 0.0)
                        .map(|speed| speed * gap as f64 / 1000.0),
                };
                if let Some(added) = added {
                    cumulative += added.max(0.0);
                }
            }
        }

        if sample.lat.is_some() || sample.speed_mps.is_some() {
            anchor = Some(Anchor {
                t_ms: sample.t_ms,
                lat: sample.lat,
                lon: sample.lon,
            });
        }
        track[index] = cumulative;
    }

    if cumulative <= 0.0 {
        return (summary_distance, false);
    }

    if let Some(total) = summary_distance {
        let scale = total / cumulative;
        for (sample, distance) in samples.iter_mut().zip(track.iter()) {
            sample.distance_m = Some(distance * scale);
        }
        (Some(total), false)
    } else {
        for (sample, distance) in samples.iter_mut().zip(track.iter()) {
            sample.distance_m = Some(*distance);
        }
        (Some(cumulative), true)
    }
}

fn sample_has_measurement(sample: &Sample) -> bool {
    sample.lat.is_some()
        || sample.lon.is_some()
        || sample.altitude_m.is_some()
        || sample.heart_rate.is_some()
        || sample.speed_mps.is_some()
        || sample.cadence.is_some()
        || sample.distance_m.is_some()
        || sample.ground_contact_time_ms.is_some()
        || sample.vertical_oscillation_cm.is_some()
        || sample.vertical_ratio_pct.is_some()
        || sample.left_ground_contact_balance_pct.is_some()
        || sample.power_w.is_some()
        || sample.jump_speed_per_min.is_some()
        || sample.blood_oxygen_pct.is_some()
}

fn is_paused(pauses: &[TimeRange], time_ms: i64) -> bool {
    pauses
        .iter()
        .any(|pause| time_ms >= pause.start_ms && time_ms < pause.end_ms)
}

fn overlaps_pause(pauses: &[TimeRange], from_ms: i64, to_ms: i64) -> bool {
    pauses
        .iter()
        .any(|pause| pause.start_ms < to_ms && pause.end_ms > from_ms)
}

pub fn haversine_m(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let radius = 6_371_008.8_f64;
    let phi1 = lat1.to_radians();
    let phi2 = lat2.to_radians();
    let delta_phi = (lat2 - lat1).to_radians();
    let delta_lambda = (lon2 - lon1).to_radians();
    let a = (delta_phi / 2.0).sin().powi(2)
        + phi1.cos() * phi2.cos() * (delta_lambda / 2.0).sin().powi(2);
    2.0 * radius * a.sqrt().asin()
}

pub fn format_filename_time(start_ms: i64, offset_min: i32) -> String {
    let local_ms = start_ms + i64::from(offset_min) * 60_000;
    match chrono::DateTime::from_timestamp_millis(local_ms) {
        Some(value) => value.format("%Y-%m-%d_%H%M").to_string(),
        None => format!("activity-{start_ms}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clears_part_time_map_before_json_parsing() {
        let input = r#"{"startTime":1700000000000,"partTimeMap":{08:00:1,09:00:2},"sportType":4}"#;
        let value = parse_json_lenient(input).unwrap();
        assert_eq!(value["sportType"], 4);
        assert!(value["partTimeMap"].as_object().unwrap().is_empty());
    }

    #[test]
    fn parses_timezone_variants() {
        assert_eq!(parse_timezone("+0800"), Some(480));
        assert_eq!(parse_timezone("+08:00"), Some(480));
        assert_eq!(parse_timezone("GMT-0530"), Some(-330));
        assert_eq!(parse_timezone("UTC+1"), Some(60));
        assert_eq!(parse_timezone("nonsense"), None);
    }

    #[test]
    fn parses_hitrack_lines() {
        let lines = parse_hitrack(
            "tp=lbs;k=0;lat=31.2;lon=121.4;alt=10;t=25200;\n\
             tp=h-r;k=1688000000000;v=142;\n\
             tp=rs;k=0;v=30;\n\
             tp=alti;k=1688000000000;v=12.5;",
        );
        assert_eq!(lines.len(), 4);
        assert!(matches!(lines[0].kind, RawKind::Location));
        assert_eq!(lines[1].v, Some(142.0));
        assert!(matches!(lines[2].kind, RawKind::Speed));
    }

    #[test]
    fn computes_haversine_distance() {
        let meters = haversine_m(31.2304, 121.4737, 31.2394, 121.4737);
        assert!((meters - 1000.0).abs() < 20.0);
    }

    #[test]
    fn speed_relative_time_is_anchored_to_start() {
        let start = 1_688_000_000_000_i64;
        let resolved = resolve_timestamp(10.0, start, 480, None, TimeFlavor::Speed);
        assert_eq!(resolved, Some(start + 15_000));
    }
}
