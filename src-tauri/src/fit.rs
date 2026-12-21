use std::collections::BTreeMap;
use std::io::Cursor;
use std::time::{SystemTime, UNIX_EPOCH};

use embedded_io_adapters::std::FromStd;
use rustyfit::profile::mesgdef;
use rustyfit::profile::typedef::{
    self, DateTime, EventType, File, LocalDateTime, Manufacturer, MessageIndex, SessionTrigger,
};
use rustyfit::proto::{Message, FIT};
use rustyfit::Encoder;

use crate::model::{is_foot_sport, sport_spec, Activity, TimeRange};

const INVALID_U16: u16 = u16::MAX;
const INVALID_U32: u32 = u32::MAX;

#[derive(Clone, Copy, Default)]
struct RecordValues {
    lat: Option<f64>,
    lon: Option<f64>,
    altitude_m: Option<f64>,
    heart_rate: Option<u16>,
    speed_mps: Option<f64>,
    cadence: Option<f64>,
    distance_m: Option<f64>,
    ground_contact_time_ms: Option<f64>,
    vertical_oscillation_cm: Option<f64>,
    vertical_ratio_pct: Option<f64>,
    left_ground_contact_balance_pct: Option<f64>,
    power_w: Option<f64>,
    jump_speed_per_min: Option<f64>,
    blood_oxygen_pct: Option<f64>,
}

struct Stats {
    avg_heart_rate: Option<u8>,
    max_heart_rate: Option<u8>,
    avg_cadence: Option<u8>,
    max_cadence: Option<u8>,
    max_speed: Option<u16>,
    avg_stance_time: Option<u16>,
    avg_vertical_oscillation: Option<u16>,
    avg_vertical_ratio: Option<u16>,
    avg_stance_time_balance: Option<u16>,
    avg_power: Option<u16>,
    max_power: Option<u16>,
}

/// Builds a FIT Activity file with one session and one lap. All source samples
/// stay available in memory; this function only decides the FIT field mapping.
pub fn encode_activity(activity: &Activity) -> Result<Vec<u8>, String> {
    let summary = &activity.summary;
    if let Some(reason) = &summary.convert_error {
        return Err(reason.clone());
    }
    if summary.duration_ms <= 0 {
        return Err("活动时长无效".to_string());
    }
    let elapsed_ms = summary.elapsed_ms.max(summary.duration_ms);
    let start_sec = summary.start_ms.div_euclid(1000);
    let end_sec = (summary.start_ms + elapsed_ms).div_euclid(1000);
    let start_dt =
        DateTime::new(u64::try_from(start_sec).map_err(|_| "活动开始时间无效".to_string())?)
            .ok_or_else(|| "活动开始时间超出 FIT 支持范围".to_string())?;
    let end_dt = DateTime::new(u64::try_from(end_sec).map_err(|_| "活动结束时间无效".to_string())?)
        .ok_or_else(|| "活动结束时间超出 FIT 支持范围".to_string())?;

    let paused_ms: i64 = merge_pauses(&activity.pauses)
        .iter()
        .map(|pause| (pause.end_ms - pause.start_ms).max(0))
        .sum();
    let timer_ms = summary.duration_ms.min((elapsed_ms - paused_ms).max(0));
    if elapsed_ms > i64::from(u32::MAX) || timer_ms > i64::from(u32::MAX) {
        return Err("活动时长超出 FIT 单圈可表示范围".to_string());
    }
    let elapsed_u32 = elapsed_ms as u32;
    let timer_u32 = timer_ms as u32;

    let mut per_second: BTreeMap<i64, RecordValues> = BTreeMap::new();
    for sample in &activity.samples {
        let second = sample.t_ms.div_euclid(1000);
        if second < start_sec || second > end_sec {
            continue;
        }
        let values = per_second.entry(second).or_default();
        if let (Some(lat), Some(lon)) = (sample.lat, sample.lon) {
            values.lat = Some(lat);
            values.lon = Some(lon);
        }
        if let Some(value) = sample.altitude_m {
            values.altitude_m = Some(value);
        }
        if let Some(value) = sample.heart_rate {
            values.heart_rate = Some(value);
        }
        if let Some(value) = sample.speed_mps {
            values.speed_mps = Some(value);
        }
        if let Some(value) = sample.cadence {
            values.cadence = Some(value);
        }
        if let Some(value) = sample.distance_m {
            values.distance_m = Some(value);
        }
        if let Some(value) = sample.ground_contact_time_ms {
            values.ground_contact_time_ms = Some(value);
        }
        if let Some(value) = sample.vertical_oscillation_cm {
            values.vertical_oscillation_cm = Some(value);
        }
        if let Some(value) = sample.vertical_ratio_pct {
            values.vertical_ratio_pct = Some(value);
        }
        if let Some(value) = sample.left_ground_contact_balance_pct {
            values.left_ground_contact_balance_pct = Some(value);
        }
        if let Some(value) = sample.power_w {
            values.power_w = Some(value);
        }
        if let Some(value) = sample.jump_speed_per_min {
            values.jump_speed_per_min = Some(value);
        }
        if let Some(value) = sample.blood_oxygen_pct {
            values.blood_oxygen_pct = Some(value);
        }
    }

    let spec = sport_spec(summary.sport_id);
    let foot_sport = is_foot_sport(spec.key);
    let mut records: Vec<(i64, Message)> = Vec::new();
    let mut cadence_cycles: Vec<f64> = Vec::new();
    let mut heart_rates: Vec<u16> = Vec::new();
    let mut speeds: Vec<f64> = Vec::new();
    let mut stance_times: Vec<f64> = Vec::new();
    let mut vertical_oscillations: Vec<f64> = Vec::new();
    let mut vertical_ratios: Vec<f64> = Vec::new();
    let mut stance_time_balances: Vec<f64> = Vec::new();
    let mut powers: Vec<f64> = Vec::new();
    let mut first_position: Option<(f64, f64)> = None;
    let mut last_position: Option<(f64, f64)> = None;

    for (second, values) in per_second {
        let Some(timestamp) = DateTime::new(second as u64) else {
            continue;
        };
        if values.lat.is_none()
            && values.lon.is_none()
            && values.altitude_m.is_none()
            && values.heart_rate.is_none()
            && values.speed_mps.is_none()
            && values.cadence.is_none()
            && values.distance_m.is_none()
            && values.ground_contact_time_ms.is_none()
            && values.vertical_oscillation_cm.is_none()
            && values.vertical_ratio_pct.is_none()
            && values.left_ground_contact_balance_pct.is_none()
            && values.power_w.is_none()
            && values.jump_speed_per_min.is_none()
            && values.blood_oxygen_pct.is_none()
        {
            continue;
        }
        let mut record = mesgdef::Record::new();
        record.timestamp = timestamp;
        if let (Some(lat), Some(lon)) = (values.lat, values.lon) {
            if let Some(semicircles) = to_semicircles(lat) {
                record.position_lat = semicircles;
            }
            if let Some(semicircles) = to_semicircles(lon) {
                record.position_long = semicircles;
            }
            if record.position_lat != i32::MAX && record.position_long != i32::MAX {
                first_position.get_or_insert((lat, lon));
                last_position = Some((lat, lon));
            }
        }
        if let Some(altitude) = values.altitude_m {
            if let Some(raw) = scaled_u16(altitude + 500.0, 5.0) {
                record.altitude = raw;
            }
            if let Some(raw) = scaled_u32(altitude + 500.0, 5.0) {
                record.enhanced_altitude = raw;
            }
        }
        if let Some(heart_rate) = values.heart_rate {
            let heart_rate = heart_rate.min(254) as u8;
            record.heart_rate = heart_rate;
            heart_rates.push(u16::from(heart_rate));
        }
        if let Some(speed) = values.speed_mps {
            if let Some(raw) = scaled_u16(speed, 1000.0) {
                record.speed = raw;
            }
            if let Some(raw) = scaled_u32(speed, 1000.0) {
                record.enhanced_speed = raw;
            }
            speeds.push(speed);
        }
        if let Some(cadence) = values.cadence {
            let cycles = if foot_sport { cadence / 2.0 } else { cadence };
            let base = cycles.floor().clamp(0.0, 254.0) as u8;
            let fraction = cycles - cycles.floor();
            record.cadence = base;
            if (0.375..0.875).contains(&fraction) {
                record.fractional_cadence = 64;
                cadence_cycles.push(f64::from(base) + 0.5);
            } else if fraction >= 0.875 {
                let rounded = base.saturating_add(1).min(254);
                record.cadence = rounded;
                cadence_cycles.push(f64::from(rounded));
            } else {
                record.fractional_cadence = 0;
                cadence_cycles.push(f64::from(base));
            }
        }
        if let Some(distance) = values.distance_m {
            if let Some(raw) = scaled_u32(distance, 100.0) {
                record.distance = raw;
            }
        }
        if let Some(ground_contact_time_ms) = values.ground_contact_time_ms {
            if let Some(raw) = scaled_u16(ground_contact_time_ms, 10.0) {
                record.stance_time = raw;
                stance_times.push(ground_contact_time_ms);
            }
        }
        if let Some(vertical_oscillation_cm) = values.vertical_oscillation_cm {
            // FIT stores centimetres as millimetres with scale 10.
            if let Some(raw) = scaled_u16(vertical_oscillation_cm, 100.0) {
                record.vertical_oscillation = raw;
                vertical_oscillations.push(vertical_oscillation_cm);
            }
        }
        if let Some(vertical_ratio_pct) = values.vertical_ratio_pct {
            if let Some(raw) = scaled_u16(vertical_ratio_pct, 100.0) {
                record.vertical_ratio = raw;
                vertical_ratios.push(vertical_ratio_pct);
            }
        }
        if let Some(left_balance_pct) = values.left_ground_contact_balance_pct {
            if let Some(raw) = scaled_u16(left_balance_pct, 100.0) {
                record.stance_time_balance = raw;
                stance_time_balances.push(left_balance_pct);
            }
        }
        if let Some(power_w) = values.power_w {
            if let Some(raw) = scaled_u16(power_w, 1.0) {
                record.power = raw;
                powers.push(power_w);
            }
        }
        if let Some(jump_speed) = values.jump_speed_per_min {
            let jump_speed = jump_speed.round().clamp(0.0, 254.0) as u8;
            record.cadence = jump_speed;
            cadence_cycles.push(f64::from(jump_speed));
        }
        if let Some(blood_oxygen_pct) = values.blood_oxygen_pct {
            if let Some(raw) = scaled_u16(blood_oxygen_pct, 10.0) {
                record.saturated_hemoglobin_percent = raw;
            }
        }

        records.push((second, Message::from(record)));
    }

    let stats = Stats {
        avg_heart_rate: average_u8(&heart_rates),
        max_heart_rate: heart_rates.iter().copied().max().map(|value| value as u8),
        avg_cadence: average_f64_to_u8(&cadence_cycles),
        max_cadence: cadence_cycles
            .iter()
            .copied()
            .fold(None, |current: Option<f64>, value| {
                Some(current.map_or(value, |existing| existing.max(value)))
            })
            .map(|value| value.round().clamp(0.0, 254.0) as u8),
        max_speed: speeds
            .iter()
            .copied()
            .fold(None, |current: Option<f64>, value| {
                Some(current.map_or(value, |existing| existing.max(value)))
            })
            .and_then(|speed| scaled_u16(speed, 1000.0)),
        avg_stance_time: average_f64_to_scaled_u16(&stance_times, 10.0),
        avg_vertical_oscillation: average_f64_to_scaled_u16(&vertical_oscillations, 100.0),
        avg_vertical_ratio: average_f64_to_scaled_u16(&vertical_ratios, 100.0),
        avg_stance_time_balance: average_f64_to_scaled_u16(&stance_time_balances, 100.0),
        avg_power: average_f64_to_scaled_u16(&powers, 1.0),
        max_power: powers
            .iter()
            .copied()
            .fold(None, |current: Option<f64>, value| {
                Some(current.map_or(value, |existing| existing.max(value)))
            })
            .and_then(|power| scaled_u16(power, 1.0)),
    };
    let sport = spec.fit_sport;
    let sub_sport = spec.fit_sub_sport;
    let distance_raw = summary
        .distance_m
        .filter(|distance| distance.is_finite() && *distance > 0.0)
        .and_then(|distance| scaled_u32(distance, 100.0));
    let calories = summary
        .calories_kcal
        .filter(|value| value.is_finite() && *value > 0.0)
        .map(|value| value.round().clamp(0.0, 65534.0) as u16);
    let timer_seconds = timer_ms as f64 / 1000.0;
    let avg_speed = summary
        .distance_m
        .filter(|distance| *distance > 0.0 && timer_seconds > 0.0)
        .and_then(|distance| scaled_u16(distance / timer_seconds, 1000.0));
    let start_position =
        first_position.and_then(|(lat, lon)| Some((to_semicircles(lat)?, to_semicircles(lon)?)));
    let end_position =
        last_position.and_then(|(lat, lon)| Some((to_semicircles(lat)?, to_semicircles(lon)?)));

    let laps = build_split_laps(activity, sport, foot_sport).unwrap_or_else(|| {
        let mut lap = mesgdef::Lap::new();
        lap.message_index = MessageIndex(0);
        lap.timestamp = end_dt;
        lap.event = typedef::Event::LAP;
        lap.event_type = EventType::STOP;
        lap.start_time = start_dt;
        lap.sport = sport;
        lap.total_elapsed_time = elapsed_u32;
        lap.total_timer_time = timer_u32;
        if let Some(raw) = distance_raw {
            lap.total_distance = raw;
        }
        if let Some(value) = calories {
            lap.total_calories = value;
        }
        apply_stats_lap(&mut lap, &stats, avg_speed);
        apply_position(
            &mut lap.start_position_lat,
            &mut lap.start_position_long,
            start_position,
        );
        apply_position(
            &mut lap.end_position_lat,
            &mut lap.end_position_long,
            end_position,
        );
        vec![lap]
    });
    let num_laps = u16::try_from(laps.len()).unwrap_or(1);

    let mut session = mesgdef::Session::new();
    session.message_index = MessageIndex(0);
    session.timestamp = end_dt;
    session.event = typedef::Event::ACTIVITY;
    session.event_type = EventType::STOP;
    session.start_time = start_dt;
    session.sport = sport;
    session.sub_sport = sub_sport;
    session.total_elapsed_time = elapsed_u32;
    session.total_timer_time = timer_u32;
    if let Some(raw) = distance_raw {
        session.total_distance = raw;
    }
    if let Some(value) = calories {
        session.total_calories = value;
    }
    session.first_lap_index = 0;
    session.num_laps = num_laps;
    session.trigger = SessionTrigger::ACTIVITY_END;
    apply_stats_session(&mut session, &stats, avg_speed);
    apply_position(
        &mut session.start_position_lat,
        &mut session.start_position_long,
        start_position,
    );
    apply_position(
        &mut session.end_position_lat,
        &mut session.end_position_long,
        end_position,
    );

    let mut activity_message = mesgdef::Activity::new();
    activity_message.timestamp = end_dt;
    activity_message.total_timer_time = timer_u32;
    activity_message.num_sessions = 1;
    activity_message.r#type = typedef::Activity::MANUAL;
    activity_message.event = typedef::Event::ACTIVITY;
    activity_message.event_type = EventType::STOP;
    activity_message.local_timestamp =
        LocalDateTime((end_sec + i64::from(summary.utc_offset_min) * 60) as u32);

    let mut file_id = mesgdef::FileId::new();
    file_id.r#type = File::ACTIVITY;
    file_id.manufacturer = Manufacturer::HUAWEI;
    file_id.product_name = "Huawei2Fit".to_string();
    let now_seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(start_sec as u64);
    file_id.time_created = DateTime::new(now_seconds).unwrap_or(start_dt);

    let mut timed: Vec<(i64, u8, Message)> = Vec::new();

    let start_event = event_message(start_dt, typedef::Event::TIMER, EventType::START);
    timed.push((start_sec, 0, start_event));
    for pause in merge_pauses(&activity.pauses) {
        let stop_sec = pause.start_ms.div_euclid(1000);
        let start_again_sec = pause.end_ms.div_euclid(1000);
        timed.push((
            stop_sec,
            0,
            event_message(
                DateTime::new(u64::try_from(stop_sec).unwrap_or(end_sec as u64)).unwrap_or(end_dt),
                typedef::Event::TIMER,
                EventType::STOP,
            ),
        ));
        timed.push((
            start_again_sec,
            0,
            event_message(
                DateTime::new(u64::try_from(start_again_sec).unwrap_or(end_sec as u64))
                    .unwrap_or(end_dt),
                typedef::Event::TIMER,
                EventType::START,
            ),
        ));
    }
    for (second, message) in records {
        timed.push((second, 1, message));
    }
    timed.push((
        end_sec,
        2,
        event_message(end_dt, typedef::Event::TIMER, EventType::STOP_ALL),
    ));
    timed.sort_by_key(|(second, order, _)| (*second, *order));

    let mut messages: Vec<Message> = Vec::new();
    messages.push(Message::from(file_id));
    messages.extend(timed.into_iter().map(|(_, _, message)| message));
    messages.extend(laps.into_iter().map(Message::from));
    messages.push(Message::from(session));
    messages.push(Message::from(activity_message));

    let mut fit = FIT {
        messages,
        ..FIT::default()
    };
    let mut cursor = Cursor::new(Vec::new());
    {
        let writer = FromStd::new(&mut cursor);
        let mut encoder = Encoder::new(writer);
        encoder
            .encode(&mut fit)
            .map_err(|error| format!("FIT 编码失败：{error}"))?;
    }
    Ok(cursor.into_inner())
}

fn event_message(timestamp: DateTime, event: typedef::Event, event_type: EventType) -> Message {
    let mut message = mesgdef::Event::new();
    message.timestamp = timestamp;
    message.event = event;
    message.event_type = event_type;
    message.event_group = 0;
    Message::from(message)
}

fn apply_stats_lap(lap: &mut mesgdef::Lap, stats: &Stats, avg_speed: Option<u16>) {
    if let Some(value) = avg_speed {
        lap.avg_speed = value;
    }
    if let Some(value) = stats.max_speed {
        lap.max_speed = value;
    }
    if let Some(value) = stats.avg_heart_rate {
        lap.avg_heart_rate = value;
    }
    if let Some(value) = stats.max_heart_rate {
        lap.max_heart_rate = value;
    }
    if let Some(value) = stats.avg_cadence {
        lap.avg_cadence = value;
    }
    if let Some(value) = stats.max_cadence {
        lap.max_cadence = value;
    }
    if let Some(value) = stats.avg_stance_time {
        lap.avg_stance_time = value;
    }
    if let Some(value) = stats.avg_vertical_oscillation {
        lap.avg_vertical_oscillation = value;
    }
    if let Some(value) = stats.avg_vertical_ratio {
        lap.avg_vertical_ratio = value;
    }
    if let Some(value) = stats.avg_stance_time_balance {
        lap.avg_stance_time_balance = value;
    }
    if let Some(value) = stats.avg_power {
        lap.avg_power = value;
    }
    if let Some(value) = stats.max_power {
        lap.max_power = value;
    }
}

fn apply_stats_session(session: &mut mesgdef::Session, stats: &Stats, avg_speed: Option<u16>) {
    if let Some(value) = avg_speed {
        session.avg_speed = value;
    }
    if let Some(value) = stats.max_speed {
        session.max_speed = value;
    }
    if let Some(value) = stats.avg_heart_rate {
        session.avg_heart_rate = value;
    }
    if let Some(value) = stats.max_heart_rate {
        session.max_heart_rate = value;
    }
    if let Some(value) = stats.avg_cadence {
        session.avg_cadence = value;
    }
    if let Some(value) = stats.max_cadence {
        session.max_cadence = value;
    }
    if let Some(value) = stats.avg_stance_time {
        session.avg_stance_time = value;
    }
    if let Some(value) = stats.avg_vertical_oscillation {
        session.avg_vertical_oscillation = value;
    }
    if let Some(value) = stats.avg_vertical_ratio {
        session.avg_vertical_ratio = value;
    }
    if let Some(value) = stats.avg_stance_time_balance {
        session.avg_stance_time_balance = value;
    }
    if let Some(value) = stats.avg_power {
        session.avg_power = value;
    }
    if let Some(value) = stats.max_power {
        session.max_power = value;
    }
}

fn apply_position(lat: &mut i32, lon: &mut i32, position: Option<(i32, i32)>) {
    if let Some((latitude, longitude)) = position {
        *lat = latitude;
        *lon = longitude;
    }
}

fn build_split_laps(
    activity: &Activity,
    sport: typedef::Sport,
    foot_sport: bool,
) -> Option<Vec<mesgdef::Lap>> {
    let splits = &activity.splits;
    if splits.is_empty() || splits.len() > usize::from(u16::MAX) {
        return None;
    }
    if splits
        .iter()
        .enumerate()
        .any(|(index, split)| split.index != index as u32 + 1)
    {
        return None;
    }

    let total_duration_ms: i64 = splits.iter().map(|split| split.duration_ms).sum();
    let duration_tolerance = 1_000_i64.max(activity.summary.duration_ms.abs() / 100);
    if (total_duration_ms - activity.summary.duration_ms).abs() > duration_tolerance {
        return None;
    }
    let total_distance_m: f64 = splits.iter().map(|split| split.distance_m).sum();
    if let Some(summary_distance) = activity.summary.distance_m {
        let tolerance = 5.0_f64.max(summary_distance * 0.01);
        if (total_distance_m - summary_distance).abs() > tolerance {
            return None;
        }
    }

    let mut laps = Vec::with_capacity(splits.len());
    let mut cursor_ms = activity.summary.start_ms;
    for (index, split) in splits.iter().enumerate() {
        if split.duration_ms <= 0 || split.distance_m <= 0.0 {
            return None;
        }
        let duration_u32 = u32::try_from(split.duration_ms).ok()?;
        let start_sec = cursor_ms.div_euclid(1000);
        let end_ms = cursor_ms.checked_add(split.duration_ms)?;
        let end_sec = end_ms.div_euclid(1000);
        let start_dt = DateTime::new(u64::try_from(start_sec).ok()?)?;
        let end_dt = DateTime::new(u64::try_from(end_sec).ok()?)?;

        let mut lap = mesgdef::Lap::new();
        lap.message_index = MessageIndex(u16::try_from(index).ok()?);
        lap.timestamp = end_dt;
        lap.event = typedef::Event::LAP;
        lap.event_type = EventType::STOP;
        lap.start_time = start_dt;
        lap.sport = sport;
        lap.total_elapsed_time = duration_u32;
        lap.total_timer_time = duration_u32;
        if let Some(raw) = scaled_u32(split.distance_m, 100.0) {
            lap.total_distance = raw;
        }
        let avg_speed_mps = split
            .pace_sec_per_km
            .filter(|pace| *pace > 0.0)
            .map(|pace| 1000.0 / pace)
            .or_else(|| {
                (split.duration_ms > 0)
                    .then_some(split.distance_m / (split.duration_ms as f64 / 1000.0))
            });
        if let Some(raw) = avg_speed_mps.and_then(|speed| scaled_u16(speed, 1000.0)) {
            lap.avg_speed = raw;
        }
        if let Some(heart_rate) = split.avg_heart_rate {
            lap.avg_heart_rate = heart_rate.min(254) as u8;
        }
        if let Some(cadence) = split.avg_cadence {
            let cycles = if foot_sport { cadence / 2.0 } else { cadence };
            lap.avg_cadence = cycles.round().clamp(0.0, 254.0) as u8;
        }
        if let Some(raw) = split
            .avg_stride_length_cm
            .and_then(|length| scaled_u16(length, 100.0))
        {
            lap.avg_step_length = raw;
        }
        if let Some(ascent) = split.ascent_m {
            lap.total_ascent = ascent.round().clamp(0.0, 65534.0) as u16;
        }
        if let Some(descent) = split.descent_m {
            lap.total_descent = descent.round().clamp(0.0, 65534.0) as u16;
        }
        laps.push(lap);
        cursor_ms = end_ms;
    }
    Some(laps)
}

fn merge_pauses(pauses: &[TimeRange]) -> Vec<TimeRange> {
    let mut sorted = pauses.to_vec();
    sorted.sort_by_key(|pause| (pause.start_ms, pause.end_ms));
    let mut merged: Vec<TimeRange> = Vec::new();
    for pause in sorted {
        if pause.end_ms <= pause.start_ms {
            continue;
        }
        if let Some(last) = merged.last_mut() {
            if pause.start_ms <= last.end_ms {
                last.end_ms = last.end_ms.max(pause.end_ms);
                continue;
            }
        }
        merged.push(pause);
    }
    merged
}

fn to_semicircles(degrees: f64) -> Option<i32> {
    if !degrees.is_finite() {
        return None;
    }
    let value = (degrees / 180.0 * 2_147_483_648.0).round();
    if value > f64::from(i32::MAX - 1) || value < f64::from(i32::MIN + 1) {
        None
    } else {
        Some(value as i32)
    }
}

fn scaled_u16(value: f64, scale: f64) -> Option<u16> {
    if !value.is_finite() || value < 0.0 {
        return None;
    }
    let raw = (value * scale).round();
    if raw >= f64::from(INVALID_U16) {
        None
    } else {
        Some(raw as u16)
    }
}

fn scaled_u32(value: f64, scale: f64) -> Option<u32> {
    if !value.is_finite() || value < 0.0 {
        return None;
    }
    let raw = (value * scale).round();
    if raw >= f64::from(INVALID_U32) {
        None
    } else {
        Some(raw as u32)
    }
}

fn average_u8(values: &[u16]) -> Option<u8> {
    if values.is_empty() {
        return None;
    }
    let sum: u64 = values.iter().map(|value| u64::from(*value)).sum();
    Some(((sum as f64 / values.len() as f64).round() as u8).min(254))
}

fn average_f64_to_u8(values: &[f64]) -> Option<u8> {
    if values.is_empty() {
        return None;
    }
    let sum: f64 = values.iter().sum();
    Some((sum / values.len() as f64).round().clamp(0.0, 254.0) as u8)
}

fn average_f64_to_scaled_u16(values: &[f64], scale: f64) -> Option<u16> {
    if values.is_empty() {
        return None;
    }
    let mean = values.iter().sum::<f64>() / values.len() as f64;
    scaled_u16(mean, scale)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{ActivitySummary, Sample, TimeRange};

    fn test_activity() -> Activity {
        let samples = vec![
            Sample {
                t_ms: 1_700_000_000_000,
                lat: Some(31.2304),
                lon: Some(121.4737),
                altitude_m: Some(10.0),
                heart_rate: Some(120),
                speed_mps: Some(2.5),
                cadence: Some(180.0),
                distance_m: Some(0.0),
                ground_contact_time_ms: None,
                vertical_oscillation_cm: None,
                vertical_ratio_pct: None,
                left_ground_contact_balance_pct: None,
                vertical_ratio_estimated: false,
                power_w: None,
                jump_speed_per_min: None,
                blood_oxygen_pct: None,
            },
            Sample {
                t_ms: 1_700_000_001_000,
                lat: Some(31.23094),
                lon: Some(121.4737),
                altitude_m: Some(10.5),
                heart_rate: Some(126),
                speed_mps: Some(2.8),
                cadence: Some(182.0),
                distance_m: Some(3.0),
                ground_contact_time_ms: None,
                vertical_oscillation_cm: None,
                vertical_ratio_pct: None,
                left_ground_contact_balance_pct: None,
                vertical_ratio_estimated: false,
                power_w: None,
                jump_speed_per_min: None,
                blood_oxygen_pct: None,
            },
            Sample {
                t_ms: 1_700_000_002_000,
                lat: Some(31.23148),
                lon: Some(121.4737),
                altitude_m: Some(11.0),
                heart_rate: Some(130),
                speed_mps: Some(3.0),
                cadence: Some(180.0),
                distance_m: Some(6.0),
                ground_contact_time_ms: None,
                vertical_oscillation_cm: None,
                vertical_ratio_pct: None,
                left_ground_contact_balance_pct: None,
                vertical_ratio_estimated: false,
                power_w: None,
                jump_speed_per_min: None,
                blood_oxygen_pct: None,
            },
        ];
        let summary = ActivitySummary {
            id: "test".to_string(),
            source_path: "/tmp/test.json".to_string(),
            source_name: "test.json".to_string(),
            record_index: 0,
            source_format: "attribute".to_string(),
            sport_id: 4,
            sport_name: "户外跑步".to_string(),
            sport_key: "running".to_string(),
            start_ms: 1_700_000_000_000,
            utc_offset_min: 480,
            duration_ms: 3_000,
            elapsed_ms: 3_000,
            distance_m: Some(9.0),
            calories_kcal: Some(12.0),
            duration_estimated: false,
            distance_estimated: false,
            has_gps: true,
            has_heart_rate: true,
            has_speed: true,
            has_altitude: true,
            has_cadence: true,
            coordinate_converted: false,
            sample_count: 3,
            warning_count: 0,
            convert_error: None,
        };
        Activity {
            summary,
            samples,
            pauses: vec![TimeRange {
                start_ms: 1_700_000_000_500,
                end_ms: 1_700_000_001_500,
            }],
            warnings: Vec::new(),
            splits: Vec::new(),
            recovery_heart_rates: Vec::new(),
            slopes: Vec::new(),
        }
    }

    #[test]
    fn encodes_valid_fit_file() {
        let activity = test_activity();
        let bytes = encode_activity(&activity).unwrap();
        assert_eq!(&bytes[8..12], b".FIT");

        let decoded = fitparser::from_bytes(&bytes).expect("independent decoder should accept FIT");
        let kinds: Vec<_> = decoded.iter().map(|record| record.kind()).collect();
        assert!(kinds.contains(&fitparser::profile::MesgNum::FileId));
        assert!(kinds.contains(&fitparser::profile::MesgNum::Session));
        assert!(kinds.contains(&fitparser::profile::MesgNum::Lap));
        assert!(kinds.contains(&fitparser::profile::MesgNum::Activity));
        assert_eq!(
            decoded
                .iter()
                .filter(|record| record.kind() == fitparser::profile::MesgNum::Record)
                .count(),
            3
        );
    }
}
