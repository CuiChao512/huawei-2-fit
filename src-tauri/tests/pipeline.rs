use std::fs;
use std::path::{Path, PathBuf};

use fitparser::profile::MesgNum;
use fitparser::{FitDataField, FitDataRecord, Value};
use huawei2fit_lib::fit::encode_activity;
use huawei2fit_lib::huawei::{collect_json_files, parse_file};
use huawei2fit_lib::model::Activity;
use serde_json::{json, Value as JsonValue};
use tempfile::tempdir;

const START_MS: i64 = 1_700_000_000_000;

fn write_file(path: &Path, content: &str) -> PathBuf {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, content).unwrap();
    path.to_path_buf()
}

fn write_json(path: &Path, content: &JsonValue) -> PathBuf {
    write_file(path, &serde_json::to_string(content).unwrap())
}

fn hitrack_with_pause() -> String {
    let mut lines = Vec::new();
    for second in 0..=10 {
        if second == 4 {
            lines.push(format!(
                "tp=lbs;k=0;lat=90;lon=-80;alt=0;t={};",
                1_700_000_000 + second
            ));
        } else {
            lines.push(format!(
                "tp=lbs;k=0;lat={:.6};lon={:.6};alt=0;t={};",
                31.2304 + second as f64 * 0.0001,
                121.4737 + second as f64 * 0.0001,
                1_700_000_000 + second
            ));
        }
        lines.push(format!(
            "tp=h-r;k={};v={};",
            1_700_000_000 + second,
            118 + second * 2
        ));
        lines.push(format!(
            "tp=alt;k={};v={:.1};",
            1_700_000_000 + second,
            10.0 + second as f64 * 0.5
        ));
        lines.push(format!(
            "tp=s-r;k={};v={};",
            1_700_000_000 + second,
            176 + second
        ));
    }
    for offset in 0..=5 {
        lines.push(format!("tp=rs;k={offset};v={};", 26 + offset));
    }
    lines.join("\n")
}

fn attribute_export() -> JsonValue {
    let detail = r#"{"totalDistance":111.0,"totalCalories":120000,"totalTime":10000,"partTimeMap":{08:00:1}}"#;
    let attribute = format!(
        "HW_EXT_TRACK_DETAIL@is{}&&HW_EXT_TRACK_SIMPLIFY@is{}",
        hitrack_with_pause(),
        detail
    );
    json!([
        {
            "sportType": 4,
            "startTime": START_MS,
            "timeZone": "+0800",
            "attribute": attribute
        }
    ])
}

fn parse_activities(content: &JsonValue, name: &str) -> Vec<Activity> {
    let directory = tempdir().unwrap();
    let path = write_json(&directory.path().join(name), content);
    let parsed = parse_file(&path);
    assert!(
        parsed.problems.is_empty(),
        "unexpected problems: {:?}",
        parsed.problems
    );
    parsed.activities
}

fn modern_export_record(sub_type: Option<i32>, summary_sport_type: i32) -> JsonValue {
    modern_export_record_with_detail(
        sub_type,
        summary_sport_type,
        format!(
            "tp=h-r;k={};v=120;\ntp=h-r;k={};v=121;",
            START_MS / 1000,
            START_MS / 1000 + 1
        ),
        2000,
    )
}

fn modern_export_record_with_detail(
    sub_type: Option<i32>,
    summary_sport_type: i32,
    detail_data: String,
    total_time_ms: i64,
) -> JsonValue {
    modern_export_record_with_detail_and_distance(
        sub_type,
        summary_sport_type,
        detail_data,
        total_time_ms,
        10.0,
    )
}

fn modern_export_record_with_detail_and_distance(
    sub_type: Option<i32>,
    summary_sport_type: i32,
    detail_data: String,
    total_time_ms: i64,
    total_distance_m: f64,
) -> JsonValue {
    let mut record = json!({
        "type": 30001,
        "startTime": START_MS,
        "timeZone": "+0800",
        "detailData": detail_data,
        "summaryData": serde_json::to_string(&json!({
            "sportType": summary_sport_type,
            "totalTime": total_time_ms,
            "totalDistance": total_distance_m
        }))
        .unwrap(),
    });
    if let Some(sub_type) = sub_type {
        record["subType"] = json!(sub_type);
    }
    record
}

fn split_export(include_extra_tags: bool) -> JsonValue {
    let extras = if include_extra_tags {
        "\
         tp=p-m;k=10000557;v=600;\n\
         tp=pm2;d=1000;n=557;p=600.000000;\n\
         tp=b-p-m;k=10001087;v=966;\n\
         tp=bpm2;d=1000;n=1087;p=966.000000;\n\
         tp=r-r-h;k=1700000000000;v=;\n"
    } else {
        ""
    };
    let detail = format!(
        "{extras}\
         tp=sec;sn=2;st=300;sd=50000;sp=600;shr=155;sc=168;ssl=88;str=0;std=3000;stp=0;sgct=0;sgia=0;ssa=0;see=0;\n\
         tp=sec;sn=1;st=600;sd=100000;sp=600;shr=150;sc=170;ssl=90;str=5000;std=1000;stp=0;sgct=0;sgia=0;ssa=0;see=0;"
    );
    modern_export_record_with_detail_and_distance(Some(4), 258, detail, 900_000, 1500.0)
}

fn running_dynamics_detail() -> String {
    let start = START_MS;
    let next = START_MS + 5_000;
    format!(
        "tp=rp;k=0;gct=300;vo=9.5;gtb=49.5;vr=-1;\n\
         tp=rp;k=5;gct=310;vo=10.0;gtb=50.5;vr=-1;\n\
         tp=s-r;k={start};v=180;\n\
         tp=s-r;k={next};v=176;\n\
         tp=rs;k={start};v=30;\n\
         tp=rs;k={next};v=32;"
    )
}

fn cycling_power_detail() -> String {
    format!(
        "tp=pow;k={};v=0;\n\
         tp=pow;k={};v=180;\n\
         tp=pow;k={};v=0;",
        START_MS,
        START_MS + 1_000,
        START_MS + 2_000
    )
}

fn value_as_f64(value: &Value) -> Option<f64> {
    match value {
        Value::Float64(number) => Some(*number),
        Value::Float32(number) => Some(f64::from(*number)),
        Value::UInt64(number) => Some(*number as f64),
        Value::UInt32(number) => Some(f64::from(*number)),
        Value::UInt16(number) => Some(f64::from(*number)),
        Value::UInt8(number) => Some(f64::from(*number)),
        Value::SInt64(number) => Some(*number as f64),
        Value::SInt32(number) => Some(f64::from(*number)),
        Value::SInt16(number) => Some(f64::from(*number)),
        Value::SInt8(number) => Some(f64::from(*number)),
        _ => None,
    }
}

fn field<'a>(record: &'a FitDataRecord, name: &str) -> Option<&'a FitDataField> {
    record.fields().iter().find(|field| field.name() == name)
}

fn assert_close(actual: Option<f64>, expected: f64, label: &str) {
    let actual = actual.unwrap_or_else(|| panic!("missing {label}"));
    assert!(
        (actual - expected).abs() < 0.01,
        "{label}: expected {expected}, got {actual}"
    );
}

#[test]
fn parses_attribute_export_with_pauses_and_invalid_part_time_map() {
    let activities = parse_activities(&attribute_export(), "legacy.json");
    assert_eq!(activities.len(), 1);
    let activity = &activities[0];
    let summary = &activity.summary;

    assert_eq!(summary.sport_name, "户外跑步");
    assert_eq!(summary.sport_key, "running");
    assert_eq!(summary.source_format, "attribute");
    assert_eq!(summary.duration_ms, 10_000);
    assert!(!summary.duration_estimated);
    assert_eq!(summary.distance_m, Some(111.0));
    assert_eq!(summary.calories_kcal, Some(120.0));
    assert_eq!(summary.sample_count, 11);
    assert!(summary.has_gps && summary.has_heart_rate && summary.has_speed);
    assert!(summary.has_altitude && summary.has_cadence);
    assert_eq!(summary.warning_count, 0);
    assert!(summary.convert_error.is_none());
    assert_eq!(activity.pauses.len(), 1);
    assert_eq!(
        activity.pauses[0].end_ms - activity.pauses[0].start_ms,
        1000
    );

    let first = &activity.samples[0];
    assert_eq!(first.heart_rate, Some(118));
    assert_eq!(first.cadence, Some(176.0));
    assert_eq!(first.altitude_m, Some(10.0));
    assert!(activity
        .samples
        .iter()
        .any(|sample| sample.speed_mps.is_some()));
    assert!(activity
        .samples
        .iter()
        .any(|sample| sample.cadence == Some(176.0)));

    let last_distance = activity.samples.last().unwrap().distance_m.unwrap();
    assert!((last_distance - 111.0).abs() < 0.05);
}

#[test]
fn parses_2026_detail_data_object() {
    let start = 1_700_100_000_000_i64;
    let detail_data = format!(
        "tp=h-r;k={};v=141;\ntp=h-r;k={};v=145;",
        start / 1000,
        start / 1000 + 1
    );
    let summary_data = serde_json::to_string(&json!({
        "totalTime": 6000,
        "totalDistance": 300.0,
        "totalCalories": 45000
    }))
    .unwrap();
    let root = json!({
        "sportType": 3,
        "startTime": start,
        "timeZone": "+08:00",
        "detailData": detail_data,
        "summaryData": summary_data
    });
    let activity = &parse_activities(&root, "new.json")[0];
    assert_eq!(activity.summary.source_format, "detailData");
    assert_eq!(activity.summary.sport_name, "户外骑行");
    assert_eq!(activity.summary.duration_ms, 6000);
    assert_eq!(activity.summary.distance_m, Some(300.0));
    assert_eq!(activity.summary.calories_kcal, Some(45.0));
    assert_eq!(activity.summary.sample_count, 2);
    assert!(!activity.summary.has_gps && activity.summary.has_heart_rate);
    assert_eq!(activity.samples[1].heart_rate, Some(145));
}

#[test]
fn parses_2026_sport_from_top_level_subtype() {
    let cases = [
        (3, 259, "户外骑行", "cycling"),
        (4, 258, "户外跑步", "running"),
        (2, 260, "登山", "hiking"),
        (5, 257, "户外步行", "walking"),
        (117, 279, "自由训练", "fitness"),
        (118, 280, "越野跑", "running"),
    ];
    let records: Vec<JsonValue> = cases
        .iter()
        .map(|&(sub_type, summary_sport_type, _, _)| {
            modern_export_record(Some(sub_type), summary_sport_type)
        })
        .collect();
    let activities = parse_activities(&JsonValue::Array(records), "modern-sports.json");

    assert_eq!(activities.len(), cases.len());
    for (activity, (sport_id, _, name, key)) in activities.iter().zip(cases) {
        assert_eq!(activity.summary.sport_id, sport_id);
        assert_eq!(activity.summary.sport_name, name);
        assert_eq!(activity.summary.sport_key, key);
        assert!(
            !activity
                .warnings
                .iter()
                .any(|warning| warning.contains("未识别的运动类型")),
            "a known 2026 sport must not be treated as unknown"
        );
    }
}

#[test]
fn normalizes_detailed_sport_ids_when_subtype_is_absent() {
    let cases = [
        (5, 257, "户外步行", "walking"),
        (4, 258, "户外跑步", "running"),
        (3, 259, "户外骑行", "cycling"),
        (2, 260, "登山", "hiking"),
        (102, 262, "泳池游泳", "swimming"),
        (101, 264, "室内跑步", "running"),
        (103, 265, "室内骑行", "cycling"),
        (104, 266, "公开水域游泳", "swimming"),
        (111, 273, "椭圆机", "fitness"),
        (117, 279, "自由训练", "fitness"),
        (118, 280, "越野跑", "running"),
        (282, 282, "徒步", "hiking"),
    ];
    let records: Vec<JsonValue> = cases
        .iter()
        .map(|&(_, detailed_id, _, _)| modern_export_record(None, detailed_id))
        .collect();
    let activities = parse_activities(&JsonValue::Array(records), "summary-sports.json");

    assert_eq!(activities.len(), cases.len());
    for (activity, (sport_id, _, name, key)) in activities.iter().zip(cases) {
        assert_eq!(activity.summary.sport_id, sport_id);
        assert_eq!(activity.summary.sport_name, name);
        assert_eq!(activity.summary.sport_key, key);
    }
}

#[test]
fn legacy_top_level_sport_type_takes_precedence_over_2026_subtype() {
    let mut record = modern_export_record(Some(3), 259);
    record["sportType"] = json!(4);
    let activity = parse_activities(&record, "legacy-field.json").remove(0);

    assert_eq!(activity.summary.sport_id, 4);
    assert_eq!(activity.summary.sport_name, "户外跑步");
    assert_eq!(activity.summary.sport_key, "running");
}

#[test]
fn unknown_2026_sport_stays_other_with_an_explicit_warning() {
    let activity = parse_activities(
        &modern_export_record(Some(9999), 9999),
        "unknown-sport.json",
    )
    .remove(0);

    assert_eq!(activity.summary.sport_id, 9999);
    assert_eq!(activity.summary.sport_name, "其他运动");
    assert_eq!(activity.summary.sport_key, "other");
    assert!(
        activity
            .warnings
            .iter()
            .any(|warning| warning.contains("未识别的运动类型编号 9999")),
        "unknown sport ids must be visible in the parsing warnings"
    );
}

#[test]
fn corrected_sports_use_the_expected_fit_sport() {
    let cases = [
        (Some(4), 258, "running"),
        (Some(3), 259, "cycling"),
        (Some(2), 260, "hiking"),
        (Some(117), 279, "training"),
    ];
    for (sub_type, summary_sport_type, expected_sport) in cases {
        let activity = parse_activities(
            &modern_export_record(sub_type, summary_sport_type),
            "fit-sport.json",
        )
        .remove(0);
        let (decoded, _) = fit_activity(&activity);
        let session = decoded
            .iter()
            .find(|record| record.kind() == MesgNum::Session)
            .expect("FIT session message");
        match field(session, "sport").expect("FIT sport field").value() {
            Value::String(sport) => assert_eq!(sport, expected_sport),
            other => panic!("unexpected FIT sport value: {other:?}"),
        }
    }
}

#[test]
fn retains_zero_step_rates_when_the_activity_has_positive_cadence() {
    let t = START_MS / 1000;
    let detail = format!(
        "tp=s-r;k={};v=0;\ntp=s-r;k={};v=0;\ntp=s-r;k={};v=120;\ntp=s-r;k={};v=121;",
        t,
        t + 5,
        t + 10,
        t + 15
    );
    let root = modern_export_record_with_detail(Some(118), 280, detail, 20_000);
    let activity = parse_activities(&root, "rest-stops.json").remove(0);

    assert_eq!(activity.summary.sport_key, "running");
    assert!(activity.summary.has_cadence);
    let cadences: Vec<f64> = activity
        .samples
        .iter()
        .filter_map(|sample| sample.cadence)
        .collect();
    assert_eq!(cadences, vec![0.0, 0.0, 120.0, 121.0]);
    assert!(
        !activity
            .warnings
            .iter()
            .any(|warning| warning.contains("步频超出有效范围")),
        "zero step rate is valid data during a rest stop"
    );
}

#[test]
fn clears_an_all_zero_cadence_series_without_a_range_warning() {
    let t = START_MS / 1000;
    let detail = format!(
        "tp=cad;k={};v=0;\ntp=cad;k={};v=0;\ntp=cad;k={};v=0;",
        t,
        t + 5,
        t + 10
    );
    let root = modern_export_record_with_detail(Some(3), 259, detail, 20_000);
    let activity = parse_activities(&root, "no-cadence-sensor.json").remove(0);

    assert!(!activity.summary.has_cadence);
    assert!(activity
        .samples
        .iter()
        .all(|sample| sample.cadence.is_none()));
    assert!(
        activity.samples.is_empty(),
        "samples containing only a discarded all-zero cadence series should be removed"
    );
    assert!(
        !activity
            .warnings
            .iter()
            .any(|warning| warning.contains("踏频超出有效范围")),
        "all-zero cadence means no usable series, not an out-of-range value"
    );
}

#[test]
fn still_rejects_cadence_values_outside_the_supported_range() {
    let t = START_MS / 1000;
    let detail = format!(
        "tp=cad;k={};v=-1;\ntp=cad;k={};v=301;\ntp=cad;k={};v=100;",
        t,
        t + 5,
        t + 10
    );
    let root = modern_export_record_with_detail(Some(3), 259, detail, 20_000);
    let activity = parse_activities(&root, "out-of-range-cadence.json").remove(0);

    assert!(activity.summary.has_cadence);
    let cadences: Vec<f64> = activity
        .samples
        .iter()
        .filter_map(|sample| sample.cadence)
        .collect();
    assert_eq!(cadences, vec![100.0]);
    assert!(activity
        .warnings
        .iter()
        .any(|warning| warning == "已忽略 2 条踏频超出有效范围"));
}

#[test]
fn non_foot_step_rate_remains_unsupported() {
    let t = START_MS / 1000;
    let detail = format!("tp=s-r;k={};v=120;", t);
    let root = modern_export_record_with_detail(Some(3), 259, detail, 2000);
    let activity = parse_activities(&root, "cycling-step-rate.json").remove(0);

    assert_eq!(activity.summary.sport_key, "cycling");
    assert!(!activity.summary.has_cadence);
    assert!(activity
        .warnings
        .iter()
        .any(|warning| warning.contains("s-r × 1")));
}

#[test]
fn parses_running_dynamics_and_derives_vertical_ratio() {
    let root = modern_export_record_with_detail(Some(4), 258, running_dynamics_detail(), 10_000);
    let activity = parse_activities(&root, "running-dynamics.json").remove(0);

    assert_eq!(activity.samples.len(), 2);
    let first = &activity.samples[0];
    assert_close(first.ground_contact_time_ms, 300.0, "gct");
    assert_close(first.vertical_oscillation_cm, 9.5, "vertical oscillation");
    assert_close(
        first.left_ground_contact_balance_pct,
        49.5,
        "left contact balance",
    );
    assert_close(first.vertical_ratio_pct, 9.5, "derived vertical ratio");
    assert!(first.vertical_ratio_estimated);

    let second = &activity.samples[1];
    assert_close(second.ground_contact_time_ms, 310.0, "gct");
    assert_close(second.vertical_oscillation_cm, 10.0, "vertical oscillation");
    assert_close(
        second.left_ground_contact_balance_pct,
        50.5,
        "left contact balance",
    );
    let expected_ratio = 10.0 / (3.2 * 60.0 / 176.0 * 100.0) * 100.0;
    assert_close(second.vertical_ratio_pct, expected_ratio, "vertical ratio");
    assert!(second.vertical_ratio_estimated);

    assert!(activity
        .warnings
        .iter()
        .all(|warning| !warning.contains("rp") && !warning.contains("未转换")));
}

#[test]
fn absent_running_dynamics_sentinels_do_not_add_warnings() {
    let detail = "tp=rp;k=0;gct=-1;vo=-1;gtb=-1;vr=-1;".to_string();
    let root = modern_export_record_with_detail(Some(4), 258, detail, 2_000);
    let activity = parse_activities(&root, "no-running-dynamics.json").remove(0);

    assert!(activity.samples.is_empty());
    assert!(activity
        .warnings
        .iter()
        .all(|warning| !warning.contains("rp")
            && !warning.contains("未转换")
            && !warning.contains("超出有效范围")));
}

#[test]
fn parses_power_and_keeps_zero_values_when_positive_power_exists() {
    let root = modern_export_record_with_detail(Some(3), 259, cycling_power_detail(), 3_000);
    let activity = parse_activities(&root, "cycling-power.json").remove(0);

    let powers: Vec<Option<f64>> = activity
        .samples
        .iter()
        .map(|sample| sample.power_w)
        .collect();
    assert_eq!(powers, vec![Some(0.0), Some(180.0), Some(0.0)]);
    assert!(activity
        .warnings
        .iter()
        .all(|warning| !warning.contains("pow") && !warning.contains("功率超出有效范围")));
}

#[test]
fn clears_an_all_zero_power_series_without_a_warning() {
    let detail = format!(
        "tp=pow;k={};v=0;\ntp=pow;k={};v=0;",
        START_MS,
        START_MS + 1_000
    );
    let root = modern_export_record_with_detail(Some(3), 259, detail, 2_000);
    let activity = parse_activities(&root, "no-power-meter.json").remove(0);

    assert!(activity
        .samples
        .iter()
        .all(|sample| sample.power_w.is_none()));
    assert!(activity.samples.is_empty());
    assert!(activity
        .warnings
        .iter()
        .all(|warning| !warning.contains("pow") && !warning.contains("功率超出有效范围")));
}

#[test]
fn parses_splits_with_normalized_units() {
    let root = split_export(false);
    let activity = parse_activities(&root, "splits.json").remove(0);

    assert_eq!(activity.splits.len(), 2);
    let first = &activity.splits[0];
    assert_eq!(first.index, 1);
    assert_close(Some(first.distance_m), 1000.0, "split distance");
    assert_eq!(first.duration_ms, 600_000);
    assert_close(first.pace_sec_per_km, 600.0, "split pace");
    assert_eq!(first.avg_heart_rate, Some(150));
    assert_close(first.avg_cadence, 170.0, "split cadence");
    assert_close(first.avg_stride_length_cm, 90.0, "split stride length");
    assert_close(first.ascent_m, 50.0, "split ascent");
    assert_close(first.descent_m, 10.0, "split descent");

    let last = &activity.splits[1];
    assert_eq!(last.index, 2);
    assert_close(Some(last.distance_m), 500.0, "partial split distance");
    assert_eq!(last.duration_ms, 300_000);
    assert_close(last.ascent_m, 0.0, "zero ascent");
    assert_close(last.descent_m, 30.0, "partial split descent");
    assert!(activity
        .warnings
        .iter()
        .all(|warning| !warning.contains("sec")));
}

#[test]
fn recognizes_pace_maps_and_empty_recovery_hr() {
    let root = split_export(true);
    let activity = parse_activities(&root, "pace-maps.json").remove(0);

    assert!(activity.recovery_heart_rates.is_empty());
    for ignored in ["p-m", "b-p-m", "pm2", "bpm2", "r-r-h"] {
        assert!(
            activity
                .warnings
                .iter()
                .all(|warning| !warning.contains(ignored)),
            "{ignored} should be recognized, not reported as unsupported"
        );
    }
}

#[test]
fn parses_non_empty_recovery_heart_rate_samples() {
    let detail = format!(
        "tp=h-r;k={};v=120;\n\
         tp=h-r;k={};v=121;\n\
         tp=r-r-h;k={};v=150;\n\
         tp=r-r-h;k={};v=;",
        START_MS,
        START_MS + 1_000,
        START_MS + 2_000,
        START_MS + 3_000
    );
    let root = modern_export_record_with_detail(Some(4), 258, detail, 2_000);
    let activity = parse_activities(&root, "recovery-hr.json").remove(0);

    assert_eq!(activity.recovery_heart_rates.len(), 1);
    assert_eq!(activity.recovery_heart_rates[0].t_ms, START_MS + 2_000);
    assert_eq!(activity.recovery_heart_rates[0].bpm, 150);
    assert!(activity
        .warnings
        .iter()
        .all(|warning| !warning.contains("r-r-h")));
}

#[test]
fn uses_end_time_as_the_activity_window_but_keeps_total_time_as_timer() {
    let detail = format!(
        "tp=h-r;k={};v=120;\ntp=h-r;k={};v=125;",
        START_MS + 5_000,
        START_MS + 15_000
    );
    let mut root = modern_export_record_with_detail(Some(4), 258, detail, 10_000);
    root["endTime"] = json!(START_MS + 20_000);
    let activity = parse_activities(&root, "extended-window.json").remove(0);

    assert_eq!(activity.samples.len(), 2);
    assert_eq!(activity.samples[1].t_ms, START_MS + 15_000);
    assert_eq!(activity.summary.duration_ms, 10_000);
    assert_eq!(activity.summary.elapsed_ms, 20_000);
    assert!(!activity.summary.duration_estimated);
    assert!(!activity
        .warnings
        .iter()
        .any(|warning| warning.contains("超出活动时间范围")));

    let (decoded, _) = fit_activity(&activity);
    let session = decoded
        .iter()
        .find(|record| record.kind() == MesgNum::Session)
        .expect("FIT session message");
    assert_close(
        field(session, "total_elapsed_time").and_then(|field| value_as_f64(field.value())),
        20.0,
        "session total_elapsed_time",
    );
    assert_close(
        field(session, "total_timer_time").and_then(|field| value_as_f64(field.value())),
        10.0,
        "session total_timer_time",
    );
}

#[test]
fn accepts_a_tail_sample_within_one_sampling_interval() {
    let end_ms = START_MS + 10_000;
    let detail = format!(
        "tp=h-r;k={};v=120;\ntp=h-r;k={};v=125;",
        START_MS + 5_000,
        end_ms + 1_000
    );
    let mut root = modern_export_record_with_detail(Some(4), 258, detail, 10_000);
    root["endTime"] = json!(end_ms);
    let activity = parse_activities(&root, "tail-tolerance.json").remove(0);

    assert_eq!(activity.samples.len(), 2);
    assert_eq!(activity.samples[1].t_ms, end_ms + 1_000);
    assert_eq!(activity.summary.elapsed_ms, 11_000);
    assert!(!activity
        .warnings
        .iter()
        .any(|warning| warning.contains("超出活动时间范围")));
}

#[test]
fn maps_jump_rope_and_parses_scp_jump_speed() {
    let detail = format!(
        "tp=h-r;k={t};v=100;\ntp=scp;k={t};v=0;\ntp=scp;k={t1};v=101;\ntp=scp;k={t2};v=88;\ntp=scp;k={t3};v=0;",
        t = START_MS + 5_000,
        t1 = START_MS + 10_000,
        t2 = START_MS + 15_000,
        t3 = START_MS + 20_000
    );
    let root = modern_export_record_with_detail(Some(283), 283, detail, 20_000);
    let activity = parse_activities(&root, "jump-rope.json").remove(0);

    assert_eq!(activity.summary.sport_id, 283);
    assert_eq!(activity.summary.sport_name, "跳绳");
    assert_eq!(activity.summary.sport_key, "fitness");
    let speeds: Vec<Option<f64>> = activity
        .samples
        .iter()
        .filter(|sample| sample.jump_speed_per_min.is_some())
        .map(|sample| sample.jump_speed_per_min)
        .collect();
    assert_eq!(speeds, vec![Some(0.0), Some(101.0), Some(88.0), Some(0.0)]);
    assert!(!activity
        .warnings
        .iter()
        .any(|warning| warning.contains("未识别") || warning.contains("scp")));

    let (decoded, _) = fit_activity(&activity);
    let session = decoded
        .iter()
        .find(|record| record.kind() == MesgNum::Session)
        .expect("FIT session message");
    match field(session, "sport").expect("FIT sport field").value() {
        Value::String(sport) => assert_eq!(sport, "jump_rope"),
        other => panic!("unexpected FIT jump-rope sport value: {other:?}"),
    }
    let records: Vec<&FitDataRecord> = decoded
        .iter()
        .filter(|record| record.kind() == MesgNum::Record)
        .collect();
    assert_eq!(records.len(), 4);
    assert_close(
        field(records[1], "cadence").and_then(|field| value_as_f64(field.value())),
        101.0,
        "jump-rope speed in FIT cadence",
    );
}

#[test]
fn parses_blood_oxygen_and_writes_its_fit_field() {
    let detail = "tp=spo2;k=5;v=98;\ntp=spo2;k=10;v=96;";
    let root = modern_export_record_with_detail(Some(2), 260, detail.to_string(), 20_000);
    let activity = parse_activities(&root, "blood-oxygen.json").remove(0);

    assert_eq!(activity.samples.len(), 2);
    assert_eq!(activity.samples[0].t_ms, START_MS + 5_000);
    assert_eq!(activity.samples[0].blood_oxygen_pct, Some(98.0));
    assert_eq!(activity.samples[1].blood_oxygen_pct, Some(96.0));
    assert!(!activity
        .warnings
        .iter()
        .any(|warning| warning.contains("spo2") || warning.contains("未转换")));

    let (decoded, _) = fit_activity(&activity);
    let records: Vec<&FitDataRecord> = decoded
        .iter()
        .filter(|record| record.kind() == MesgNum::Record)
        .collect();
    assert_eq!(records.len(), 2);
    assert_close(
        field(records[0], "saturated_hemoglobin_percent")
            .and_then(|field| value_as_f64(field.value())),
        98.0,
        "saturated_hemoglobin_percent",
    );
}

#[test]
fn ignores_negative_ihr_placeholder_without_a_warning() {
    let detail = format!(
        "tp=h-r;k={};v=120;\ntp=h-r;k={};v=125;\ntp=i-h-r;k={};v=-1;\ntp=i-h-r;k={};v=-1;",
        START_MS,
        START_MS + 1_000,
        START_MS,
        START_MS + 1_000
    );
    let root = modern_export_record_with_detail(Some(4), 258, detail, 2_000);
    let activity = parse_activities(&root, "invalid-heart-rate.json").remove(0);

    assert_eq!(activity.samples.len(), 2);
    assert_eq!(activity.samples[0].heart_rate, Some(120));
    assert!(!activity
        .warnings
        .iter()
        .any(|warning| warning.contains("i-h-r") || warning.contains("未转换")));
}

#[test]
fn parses_slope_segments_without_treating_them_as_samples() {
    let detail = "\
         tp=slop;no=2;lv=2;dist=5754.1;asc=255.1;gd=5.0;ct=1978000;sd=33633.5;sti=1026;eti=1411;sai=1026;eai=1411;\n\
         tp=slop;no=1;lv=1;dist=1097.7;asc=25.8;gd=2.0;ct=280000;sd=32513.7;sti=969;eti=1025;sai=969;eai=1025;";
    let root = modern_export_record_with_detail(Some(3), 259, detail.to_string(), 1_260_500);
    let activity = parse_activities(&root, "slope-segments.json").remove(0);

    assert!(activity.samples.is_empty());
    assert_eq!(activity.slopes.len(), 2);
    let first = &activity.slopes[0];
    assert_eq!(first.index, 1);
    assert_close(Some(first.distance_m), 1097.7, "slope distance");
    assert_eq!(first.duration_ms, 280_000);
    assert_close(first.ascent_m, 25.8, "slope ascent");
    assert_close(first.grade_pct, 2.0, "slope grade");
    assert_close(first.start_distance_m, 32_513.7, "slope start distance");
    assert_eq!(activity.slopes[1].index, 2);
    assert_close(
        Some(activity.slopes[1].distance_m),
        5754.1,
        "second slope distance",
    );
    assert!(!activity
        .warnings
        .iter()
        .any(|warning| warning.contains("slop") || warning.contains("未转换")));
}

#[test]
fn converts_gcj02_coordinates_to_wgs84_for_samples_and_fit() {
    let detail = format!(
        "tp=lbs;k=0;lat=39.993680;lon=116.204487;alt=10;t={};\n\
         tp=lbs;k=1;lat=39.993700;lon=116.204500;alt=10;t={};",
        START_MS,
        START_MS + 1_000
    );

    for label in [None, Some("(null)"), Some("GCJ02")] {
        let mut root = modern_export_record_with_detail(Some(4), 258, detail.clone(), 2_000);
        if let Some(label) = label {
            let mut summary: JsonValue =
                serde_json::from_str(root["summaryData"].as_str().unwrap()).unwrap();
            summary["coordinate"] = json!(label);
            root["summaryData"] = json!(summary.to_string());
        }
        let activity = parse_activities(&root, "gcj-coordinates.json").remove(0);

        assert!(activity.summary.coordinate_converted);
        assert_close(activity.samples[0].lat, 39.9924158207, "converted latitude");
        assert_close(
            activity.samples[0].lon,
            116.1983708587,
            "converted longitude",
        );

        let (decoded, _) = fit_activity(&activity);
        let record = decoded
            .iter()
            .find(|record| record.kind() == MesgNum::Record)
            .expect("FIT record");
        let semicircles = field(record, "position_lat")
            .and_then(|field| value_as_f64(field.value()))
            .unwrap();
        assert_close(
            Some(semicircles * 180.0 / 2_147_483_648.0),
            39.9924158207,
            "FIT position_lat in degrees",
        );
    }
}

#[test]
fn leaves_explicit_wgs84_and_unknown_coordinates_unconverted() {
    let detail = format!(
        "tp=h-r;k={};v=120;\ntp=lbs;k=0;lat=31.230400;lon=121.473700;alt=10;t={};",
        START_MS, START_MS
    );
    let mut root = modern_export_record_with_detail(Some(4), 258, detail.clone(), 2_000);
    let mut summary: JsonValue =
        serde_json::from_str(root["summaryData"].as_str().unwrap()).unwrap();
    summary["coordinate"] = json!("WGS84");
    root["summaryData"] = json!(summary.to_string());
    let activity = parse_activities(&root, "wgs84-coordinates.json").remove(0);
    assert!(!activity.summary.coordinate_converted);
    assert_equal_optional(activity.samples[0].lat, 31.2304);
    assert_equal_optional(activity.samples[0].lon, 121.4737);

    let mut unknown = modern_export_record_with_detail(Some(4), 258, detail, 2_000);
    let mut summary: JsonValue =
        serde_json::from_str(unknown["summaryData"].as_str().unwrap()).unwrap();
    summary["coordinate"] = json!("BD09");
    unknown["summaryData"] = json!(summary.to_string());
    let activity = parse_activities(&unknown, "unknown-coordinates.json").remove(0);
    assert!(!activity.summary.coordinate_converted);
    assert_equal_optional(activity.samples[0].lat, 31.2304);
    assert!(activity
        .warnings
        .iter()
        .any(|warning| warning.contains("未识别的坐标系统 BD09")));
}

fn assert_equal_optional(actual: Option<f64>, expected: f64) {
    assert!((actual.expect("missing coordinate") - expected).abs() < 1e-9);
}

#[test]
fn accepts_summary_data_as_an_object() {
    let start = 1_700_100_000_000_i64;
    let root = json!({
        "sportType": 3,
        "startTime": start,
        "timeZone": "+08:00",
        "detailData": "",
        "summaryData": {"totalTime": 4000, "totalDistance": 120.0}
    });
    let activity = &parse_activities(&root, "object-summary.json")[0];
    assert_eq!(activity.summary.duration_ms, 4000);
    assert_eq!(activity.summary.distance_m, Some(120.0));
}

#[test]
fn parses_old_motion_path_wrapper() {
    let attribute = format!(
        "HW_EXT_TRACK_DETAIL@istp=h-r;k={};v=101;&&HW_EXT_TRACK_SIMPLIFY@is{{\"totalTime\":2000}}",
        START_MS / 1000
    );
    let root = json!([
        {
            "recordDay": 20231114,
            "motionPathData": [
                {
                    "sportType": 5,
                    "startTime": START_MS,
                    "timeZone": "+0800",
                    "attribute": attribute
                }
            ]
        }
    ]);
    let activity = &parse_activities(&root, "old.json")[0];
    assert_eq!(activity.summary.sport_name, "户外步行");
    assert_eq!(activity.summary.duration_ms, 2000);
    assert_eq!(activity.summary.sample_count, 1);
    assert!(activity.summary.has_heart_rate);
}

#[test]
fn keeps_summary_only_activity_convertible() {
    let root = json!({
        "sportType": 117,
        "startTime": START_MS,
        "timeZone": "+0800",
        "detailData": "",
        "summaryData": "{\"totalTime\":60000,\"totalDistance\":0,\"totalCalories\":0}"
    });
    let activity = parse_activities(&root, "summary-only.json").remove(0);
    assert_eq!(activity.samples.len(), 0);
    assert_eq!(activity.summary.duration_ms, 60_000);
    assert!(activity.summary.convert_error.is_none());
    assert!(!activity.warnings.is_empty());

    let bytes = encode_activity(&activity).expect("summary-only FIT should encode");
    let decoded = fitparser::from_bytes(&bytes).expect("summary-only FIT should decode");
    assert!(decoded
        .iter()
        .any(|record| record.kind() == MesgNum::Session));
    assert_eq!(
        decoded
            .iter()
            .filter(|record| record.kind() == MesgNum::Record)
            .count(),
        0
    );
}

#[test]
fn ignores_unrelated_json_and_reports_broken_json() {
    let directory = tempdir().unwrap();
    let unrelated = write_json(
        &directory.path().join("unrelated.json"),
        &json!({"hello": "world"}),
    );
    let parsed = parse_file(&unrelated);
    assert_eq!(parsed.recognized, 0);
    assert!(parsed.problems.is_empty());

    let broken = write_file(&directory.path().join("broken.json"), "{ not json");
    let parsed = parse_file(&broken);
    assert_eq!(parsed.recognized, 0);
    assert_eq!(parsed.problems.len(), 1);
}

#[test]
fn activity_ids_are_stable_for_reimport() {
    let directory = tempdir().unwrap();
    let path = write_json(&directory.path().join("legacy.json"), &attribute_export());
    let first = parse_file(&path).activities.remove(0);
    let second = parse_file(&path).activities.remove(0);
    assert_eq!(first.summary.id, second.summary.id);
    assert_eq!(first.summary.source_path, second.summary.source_path);
}

#[test]
fn scans_directories_recursively_and_skips_hidden_files() {
    let directory = tempdir().unwrap();
    write_file(&directory.path().join("root.json"), "[]");
    write_file(&directory.path().join("nested/deeper/child.json"), "[]");
    write_file(&directory.path().join(".hidden/secret.json"), "[]");
    write_file(&directory.path().join("notes.txt"), "hello");

    let (files, issues) = collect_json_files(&[directory.path().display().to_string()]);
    assert!(issues.is_empty());
    let names: Vec<String> = files
        .iter()
        .map(|path| path.file_name().unwrap().to_string_lossy().to_string())
        .collect();
    assert_eq!(names, vec!["child.json", "root.json"]);
}

fn fit_activity(activity: &Activity) -> (Vec<FitDataRecord>, Vec<u8>) {
    let bytes = encode_activity(activity).expect("FIT encoding should succeed");
    let decoded = fitparser::from_bytes(&bytes).expect("independent decoder should accept FIT");
    (decoded, bytes)
}

#[test]
fn repository_sample_export_parses_and_converts() {
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../examples/huawei-motion-sample.json");
    let parsed = parse_file(&path);
    assert!(parsed.problems.is_empty(), "{:?}", parsed.problems);
    assert_eq!(parsed.activities.len(), 2);
    assert_eq!(parsed.activities[0].summary.sport_name, "户外跑步");
    assert_eq!(parsed.activities[1].summary.sport_name, "户外骑行");
    for activity in &parsed.activities {
        assert!(activity.summary.sample_count > 50);
        let bytes = encode_activity(activity).expect("sample activity should encode");
        let decoded = fitparser::from_bytes(&bytes).expect("sample FIT should decode");
        assert!(decoded
            .iter()
            .any(|record| record.kind() == MesgNum::Session));
    }
}

#[test]
fn fit_output_contains_records_session_and_timer_time() {
    let activity = parse_activities(&attribute_export(), "legacy.json").remove(0);
    let (decoded, bytes) = fit_activity(&activity);
    assert_eq!(&bytes[8..12], b".FIT");

    let kinds: Vec<MesgNum> = decoded.iter().map(|record| record.kind()).collect();
    assert!(kinds.contains(&MesgNum::FileId));
    assert!(kinds.contains(&MesgNum::Event));
    assert!(kinds.contains(&MesgNum::Lap));
    assert!(kinds.contains(&MesgNum::Session));
    assert!(kinds.contains(&MesgNum::Activity));
    let records: Vec<&FitDataRecord> = decoded
        .iter()
        .filter(|record| record.kind() == MesgNum::Record)
        .collect();
    assert_eq!(records.len(), 11);

    let session = decoded
        .iter()
        .find(|record| record.kind() == MesgNum::Session)
        .unwrap();
    assert_close(
        field(session, "total_elapsed_time").and_then(|field| value_as_f64(field.value())),
        10.0,
        "total_elapsed_time",
    );
    assert_close(
        field(session, "total_timer_time").and_then(|field| value_as_f64(field.value())),
        9.0,
        "total_timer_time",
    );
    assert_close(
        field(session, "total_distance").and_then(|field| value_as_f64(field.value())),
        111.0,
        "total_distance",
    );
    assert_close(
        field(session, "total_calories").and_then(|field| value_as_f64(field.value())),
        120.0,
        "total_calories",
    );
    assert_close(
        field(session, "num_laps").and_then(|field| value_as_f64(field.value())),
        1.0,
        "fallback session num_laps",
    );

    let first = records[0];
    assert!(field(first, "position_lat").is_some());
    assert!(field(first, "position_long").is_some());
    assert!(field(first, "heart_rate").is_some());
    assert!(records.iter().any(|record| {
        field(record, "speed").is_some() || field(record, "enhanced_speed").is_some()
    }));

    let last_distance = field(records[10], "distance")
        .and_then(|field| value_as_f64(field.value()))
        .unwrap();
    assert!((last_distance - 111.0).abs() < 0.5);
}

#[test]
fn fit_output_contains_running_dynamics_fields() {
    let root = modern_export_record_with_detail(Some(4), 258, running_dynamics_detail(), 10_000);
    let activity = parse_activities(&root, "running-dynamics-fit.json").remove(0);
    let (decoded, _) = fit_activity(&activity);

    let records: Vec<&FitDataRecord> = decoded
        .iter()
        .filter(|record| record.kind() == MesgNum::Record)
        .collect();
    assert_eq!(records.len(), 2);

    let first = records[0];
    assert_close(
        field(first, "stance_time").and_then(|field| value_as_f64(field.value())),
        300.0,
        "stance_time",
    );
    assert_close(
        field(first, "vertical_oscillation").and_then(|field| value_as_f64(field.value())),
        95.0,
        "vertical_oscillation (mm)",
    );
    assert_close(
        field(first, "stance_time_balance").and_then(|field| value_as_f64(field.value())),
        49.5,
        "stance_time_balance",
    );
    assert_close(
        field(first, "vertical_ratio").and_then(|field| value_as_f64(field.value())),
        9.5,
        "vertical_ratio",
    );

    let session = decoded
        .iter()
        .find(|record| record.kind() == MesgNum::Session)
        .expect("FIT session message");
    assert_close(
        field(session, "avg_stance_time").and_then(|field| value_as_f64(field.value())),
        305.0,
        "avg_stance_time",
    );
    assert_close(
        field(session, "avg_vertical_oscillation").and_then(|field| value_as_f64(field.value())),
        97.5,
        "avg_vertical_oscillation (mm)",
    );
    assert_close(
        field(session, "avg_stance_time_balance").and_then(|field| value_as_f64(field.value())),
        50.0,
        "avg_stance_time_balance",
    );
    assert_close(
        field(session, "avg_vertical_ratio").and_then(|field| value_as_f64(field.value())),
        9.333333,
        "avg_vertical_ratio",
    );
}

#[test]
fn fit_output_contains_power_fields() {
    let root = modern_export_record_with_detail(Some(3), 259, cycling_power_detail(), 3_000);
    let activity = parse_activities(&root, "cycling-power-fit.json").remove(0);
    let (decoded, _) = fit_activity(&activity);

    let records: Vec<&FitDataRecord> = decoded
        .iter()
        .filter(|record| record.kind() == MesgNum::Record)
        .collect();
    assert_eq!(records.len(), 3);
    assert_close(
        field(records[0], "power").and_then(|field| value_as_f64(field.value())),
        0.0,
        "power at start",
    );
    assert_close(
        field(records[1], "power").and_then(|field| value_as_f64(field.value())),
        180.0,
        "power at peak",
    );

    let session = decoded
        .iter()
        .find(|record| record.kind() == MesgNum::Session)
        .expect("FIT session message");
    assert_close(
        field(session, "avg_power").and_then(|field| value_as_f64(field.value())),
        60.0,
        "avg_power",
    );
    assert_close(
        field(session, "max_power").and_then(|field| value_as_f64(field.value())),
        180.0,
        "max_power",
    );
}

#[test]
fn fit_output_generates_one_lap_per_split() {
    let root = split_export(false);
    let activity = parse_activities(&root, "splits-fit.json").remove(0);
    let (decoded, _) = fit_activity(&activity);

    let laps: Vec<&FitDataRecord> = decoded
        .iter()
        .filter(|record| record.kind() == MesgNum::Lap)
        .collect();
    assert_eq!(laps.len(), 2);
    let first = laps[0];
    assert_close(
        field(first, "total_timer_time").and_then(|field| value_as_f64(field.value())),
        600.0,
        "first lap timer time",
    );
    assert_close(
        field(first, "total_distance").and_then(|field| value_as_f64(field.value())),
        1000.0,
        "first lap distance",
    );
    assert_close(
        field(first, "enhanced_avg_speed").and_then(|field| value_as_f64(field.value())),
        1000.0 / 600.0,
        "first lap avg speed",
    );
    assert_close(
        field(first, "avg_heart_rate").and_then(|field| value_as_f64(field.value())),
        150.0,
        "first lap avg heart rate",
    );
    assert_close(
        field(first, "avg_running_cadence").and_then(|field| value_as_f64(field.value())),
        85.0,
        "first lap cadence in foot cycles",
    );
    assert_close(
        field(first, "avg_step_length").and_then(|field| value_as_f64(field.value())),
        900.0,
        "first lap step length in mm",
    );
    assert_close(
        field(first, "total_ascent").and_then(|field| value_as_f64(field.value())),
        50.0,
        "first lap ascent",
    );
    assert_close(
        field(first, "total_descent").and_then(|field| value_as_f64(field.value())),
        10.0,
        "first lap descent",
    );

    let second = laps[1];
    assert_close(
        field(second, "total_distance").and_then(|field| value_as_f64(field.value())),
        500.0,
        "partial lap distance",
    );
    assert_close(
        field(second, "total_timer_time").and_then(|field| value_as_f64(field.value())),
        300.0,
        "partial lap timer time",
    );

    let session = decoded
        .iter()
        .find(|record| record.kind() == MesgNum::Session)
        .expect("FIT session message");
    assert_close(
        field(session, "num_laps").and_then(|field| value_as_f64(field.value())),
        2.0,
        "session num_laps",
    );
    assert_close(
        field(session, "first_lap_index").and_then(|field| value_as_f64(field.value())),
        0.0,
        "session first_lap_index",
    );
}
