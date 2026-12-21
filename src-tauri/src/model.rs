use rustyfit::profile::typedef::{Sport, SubSport};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySummary {
    pub id: String,
    pub source_path: String,
    pub source_name: String,
    pub record_index: usize,
    pub source_format: String,
    pub sport_id: i32,
    pub sport_name: String,
    pub sport_key: String,
    pub start_ms: i64,
    pub utc_offset_min: i32,
    pub duration_ms: i64,
    pub elapsed_ms: i64,
    pub distance_m: Option<f64>,
    pub calories_kcal: Option<f64>,
    pub duration_estimated: bool,
    pub distance_estimated: bool,
    pub has_gps: bool,
    pub has_heart_rate: bool,
    pub has_speed: bool,
    pub has_altitude: bool,
    pub has_cadence: bool,
    pub coordinate_converted: bool,
    pub sample_count: usize,
    pub warning_count: usize,
    pub convert_error: Option<String>,
}

impl ActivitySummary {
    pub fn convertible(&self) -> bool {
        self.convert_error.is_none()
    }
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    pub t_ms: i64,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub altitude_m: Option<f64>,
    pub heart_rate: Option<u16>,
    pub speed_mps: Option<f64>,
    pub cadence: Option<f64>,
    pub distance_m: Option<f64>,
    pub ground_contact_time_ms: Option<f64>,
    pub vertical_oscillation_cm: Option<f64>,
    pub vertical_ratio_pct: Option<f64>,
    pub left_ground_contact_balance_pct: Option<f64>,
    pub vertical_ratio_estimated: bool,
    pub power_w: Option<f64>,
    pub jump_speed_per_min: Option<f64>,
    pub blood_oxygen_pct: Option<f64>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TimeRange {
    pub start_ms: i64,
    pub end_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySplit {
    pub index: u32,
    pub distance_m: f64,
    pub duration_ms: i64,
    pub pace_sec_per_km: Option<f64>,
    pub avg_heart_rate: Option<u16>,
    pub avg_cadence: Option<f64>,
    pub avg_stride_length_cm: Option<f64>,
    pub ascent_m: Option<f64>,
    pub descent_m: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivitySlopeSegment {
    pub index: u32,
    pub distance_m: f64,
    pub duration_ms: i64,
    pub ascent_m: Option<f64>,
    pub grade_pct: Option<f64>,
    pub start_distance_m: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryHeartRate {
    pub t_ms: i64,
    pub bpm: u16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityDetail {
    #[serde(flatten)]
    pub summary: ActivitySummary,
    pub samples: Vec<Sample>,
    pub pauses: Vec<TimeRange>,
    pub warnings: Vec<String>,
    pub splits: Vec<ActivitySplit>,
    pub recovery_heart_rates: Vec<RecoveryHeartRate>,
    pub slopes: Vec<ActivitySlopeSegment>,
}

#[derive(Debug, Clone)]
pub struct Activity {
    pub summary: ActivitySummary,
    pub samples: Vec<Sample>,
    pub pauses: Vec<TimeRange>,
    pub warnings: Vec<String>,
    pub splits: Vec<ActivitySplit>,
    pub recovery_heart_rates: Vec<RecoveryHeartRate>,
    pub slopes: Vec<ActivitySlopeSegment>,
}

impl Activity {
    pub fn detail(&self) -> ActivityDetail {
        ActivityDetail {
            summary: self.summary.clone(),
            samples: self.samples.clone(),
            pauses: self.pauses.clone(),
            warnings: self.warnings.clone(),
            splits: self.splits.clone(),
            recovery_heart_rates: self.recovery_heart_rates.clone(),
            slopes: self.slopes.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportIssue {
    pub path: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub activities: Vec<ActivitySummary>,
    pub added: usize,
    pub replaced: usize,
    pub files_scanned: usize,
    pub files_ignored: usize,
    pub issues: Vec<ImportIssue>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertItem {
    pub id: String,
    pub source_name: String,
    pub sport_name: String,
    pub start_ms: i64,
    pub utc_offset_min: i32,
    pub success: bool,
    pub path: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertReport {
    pub output_dir: String,
    pub succeeded: usize,
    pub failed: usize,
    pub items: Vec<ConvertItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportProgress {
    pub phase: String,
    pub done: usize,
    pub total: usize,
    pub current: Option<String>,
    pub activities_found: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertProgress {
    pub done: usize,
    pub total: usize,
    pub current: Option<String>,
}

#[derive(Debug, Clone)]
pub struct SportSpec {
    pub id: i32,
    pub name: &'static str,
    pub key: &'static str,
    pub fit_sport: Sport,
    pub fit_sub_sport: SubSport,
    pub file_name: &'static str,
}

/// Maps the sport ids observed in Huawei privacy-center exports to display
/// metadata and the closest standard FIT sport/sub-sport pair.
pub fn sport_spec(id: i32) -> SportSpec {
    use Sport as S;
    use SubSport as SS;

    match id {
        4 => SportSpec {
            id,
            name: "户外跑步",
            key: "running",
            fit_sport: S::RUNNING,
            fit_sub_sport: SS::GENERIC,
            file_name: "Running",
        },
        101 => SportSpec {
            id,
            name: "室内跑步",
            key: "running",
            fit_sport: S::RUNNING,
            fit_sub_sport: SS::TREADMILL,
            file_name: "Treadmill",
        },
        118 => SportSpec {
            id,
            name: "越野跑",
            key: "running",
            fit_sport: S::RUNNING,
            fit_sub_sport: SS::TRAIL,
            file_name: "TrailRun",
        },
        5 => SportSpec {
            id,
            name: "户外步行",
            key: "walking",
            fit_sport: S::WALKING,
            fit_sub_sport: SS::GENERIC,
            file_name: "Walking",
        },
        3 => SportSpec {
            id,
            name: "户外骑行",
            key: "cycling",
            fit_sport: S::CYCLING,
            fit_sub_sport: SS::GENERIC,
            file_name: "Cycling",
        },
        103 => SportSpec {
            id,
            name: "室内骑行",
            key: "cycling",
            fit_sport: S::CYCLING,
            fit_sub_sport: SS::INDOOR_CYCLING,
            file_name: "IndoorCycling",
        },
        102 | 262 => SportSpec {
            id,
            name: "泳池游泳",
            key: "swimming",
            fit_sport: S::SWIMMING,
            fit_sub_sport: SS::LAP_SWIMMING,
            file_name: "PoolSwim",
        },
        104 => SportSpec {
            id,
            name: "公开水域游泳",
            key: "swimming",
            fit_sport: S::SWIMMING,
            fit_sub_sport: SS::OPEN_WATER,
            file_name: "OpenWaterSwim",
        },
        282 => SportSpec {
            id,
            name: "徒步",
            key: "hiking",
            fit_sport: S::HIKING,
            fit_sub_sport: SS::GENERIC,
            file_name: "Hiking",
        },
        2 => SportSpec {
            id,
            name: "登山",
            key: "hiking",
            fit_sport: S::HIKING,
            fit_sub_sport: SS::GENERIC,
            file_name: "Mountaineering",
        },
        111 => SportSpec {
            id,
            name: "椭圆机",
            key: "fitness",
            fit_sport: S::FITNESS_EQUIPMENT,
            fit_sub_sport: SS::ELLIPTICAL,
            file_name: "Elliptical",
        },
        145 => SportSpec {
            id,
            name: "CrossFit",
            key: "fitness",
            fit_sport: S::TRAINING,
            fit_sub_sport: SS::GENERIC,
            file_name: "CrossFit",
        },
        117 => SportSpec {
            id,
            name: "自由训练",
            key: "fitness",
            fit_sport: S::TRAINING,
            fit_sub_sport: SS::GENERIC,
            file_name: "FreeWeights",
        },
        283 => SportSpec {
            id,
            name: "跳绳",
            key: "fitness",
            fit_sport: S::JUMP_ROPE,
            fit_sub_sport: SS::GENERIC,
            file_name: "JumpRope",
        },
        _ => SportSpec {
            id,
            name: "其他运动",
            key: "other",
            fit_sport: S::GENERIC,
            fit_sub_sport: SS::GENERIC,
            file_name: "Workout",
        },
    }
}

pub fn is_foot_sport(sport_key: &str) -> bool {
    matches!(sport_key, "running" | "walking" | "hiking")
}
