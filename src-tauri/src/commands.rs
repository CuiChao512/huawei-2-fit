use std::collections::BTreeSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::fit::encode_activity;
use crate::huawei::{collect_json_files, format_filename_time, parse_file};
use crate::model::{
    sport_spec, Activity, ActivityDetail, ConvertItem, ConvertProgress, ConvertReport, ImportIssue,
    ImportProgress, ImportReport,
};
use crate::state::AppState;

#[tauri::command]
pub async fn import_sources(
    app: AppHandle,
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<ImportReport, String> {
    let state = state.inner().clone();
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || import_blocking(&app, &state, paths))
        .await
        .map_err(|error| format!("导入任务异常：{error}"))?
}

#[tauri::command]
pub fn get_activity_detail(
    state: State<'_, AppState>,
    id: String,
) -> Result<ActivityDetail, String> {
    let guard = state
        .activities
        .read()
        .unwrap_or_else(|error| error.into_inner());
    guard
        .get(&id)
        .map(|activity| activity.detail())
        .ok_or_else(|| "活动已不在当前库中，请重新导入".to_string())
}

#[tauri::command]
pub async fn convert_activities(
    app: AppHandle,
    state: State<'_, AppState>,
    ids: Vec<String>,
    output_dir: String,
) -> Result<ConvertReport, String> {
    let state = state.inner().clone();
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || convert_blocking(&app, &state, ids, &output_dir))
        .await
        .map_err(|error| format!("转换任务异常：{error}"))?
}

#[tauri::command]
pub fn reveal_path(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let target = fs::canonicalize(&path).map_err(|error| format!("路径不存在：{error}"))?;
    let allowed = state
        .last_output
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .clone()
        .ok_or_else(|| "还没有可显示的输出目录".to_string())?;
    if !target.starts_with(&allowed) {
        return Err("只能显示本次转换的输出文件".to_string());
    }
    reveal_in_file_manager(&target)
}

fn import_blocking(
    app: &AppHandle,
    state: &AppState,
    paths: Vec<String>,
) -> Result<ImportReport, String> {
    import_work(state, paths, |progress| {
        let _ = app.emit("import-progress", progress);
    })
}

fn import_work<F: FnMut(ImportProgress)>(
    state: &AppState,
    paths: Vec<String>,
    mut on_progress: F,
) -> Result<ImportReport, String> {
    let _guard = state.try_busy()?;
    if paths.is_empty() {
        return Err("没有选择要导入的文件或文件夹".to_string());
    }

    let (files, mut issues) = collect_json_files(&paths);
    let total = files.len();
    on_progress(ImportProgress {
        phase: "扫描".to_string(),
        done: 0,
        total,
        current: None,
        activities_found: 0,
    });
    let mut parsed: Vec<Arc<Activity>> = Vec::new();
    let mut files_ignored = 0usize;

    for (index, file) in files.iter().enumerate() {
        let outcome = parse_file(file);
        if outcome.recognized == 0 && outcome.problems.is_empty() {
            files_ignored += 1;
        }
        for problem in outcome.problems {
            issues.push(ImportIssue {
                path: file.display().to_string(),
                reason: problem,
            });
        }
        parsed.extend(outcome.activities.into_iter().map(Arc::new));
        on_progress(ImportProgress {
            phase: "解析".to_string(),
            done: index + 1,
            total,
            current: Some(
                file.file_name()
                    .map(|name| name.to_string_lossy().to_string())
                    .unwrap_or_default(),
            ),
            activities_found: parsed.len(),
        });
    }

    let mut added = 0usize;
    let mut replaced = 0usize;
    {
        let mut guard = state
            .activities
            .write()
            .unwrap_or_else(|error| error.into_inner());
        for activity in parsed {
            let id = activity.summary.id.clone();
            if guard.insert(id, activity).is_some() {
                replaced += 1;
            } else {
                added += 1;
            }
        }
    }

    Ok(ImportReport {
        activities: state.summaries(),
        added,
        replaced,
        files_scanned: total,
        files_ignored,
        issues,
    })
}

fn convert_blocking(
    app: &AppHandle,
    state: &AppState,
    ids: Vec<String>,
    output_dir: &str,
) -> Result<ConvertReport, String> {
    convert_work(state, ids, output_dir, |progress| {
        let _ = app.emit("convert-progress", progress);
    })
}

fn convert_work<F: FnMut(ConvertProgress)>(
    state: &AppState,
    ids: Vec<String>,
    output_dir: &str,
    mut on_progress: F,
) -> Result<ConvertReport, String> {
    let _guard = state.try_busy()?;
    let mut seen = BTreeSet::new();
    let ids: Vec<String> = ids
        .into_iter()
        .filter(|id| seen.insert(id.clone()))
        .collect();
    if ids.is_empty() {
        return Err("没有选择要转换的活动".to_string());
    }

    let output_path = PathBuf::from(output_dir);
    let metadata =
        fs::metadata(&output_path).map_err(|error| format!("无法访问输出文件夹：{error}"))?;
    if !metadata.is_dir() {
        return Err("输出位置不是文件夹".to_string());
    }
    let output_path =
        fs::canonicalize(&output_path).map_err(|error| format!("无法解析输出文件夹：{error}"))?;
    check_writable(&output_path)?;
    {
        let mut last_output = state
            .last_output
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        *last_output = Some(output_path.clone());
    }

    let activity_snapshot: Vec<(String, Option<Arc<Activity>>)> = {
        let guard = state
            .activities
            .read()
            .unwrap_or_else(|error| error.into_inner());
        ids.iter()
            .map(|id| (id.clone(), guard.get(id).cloned()))
            .collect()
    };

    let total = activity_snapshot.len();
    on_progress(ConvertProgress {
        done: 0,
        total,
        current: None,
    });
    let mut items = Vec::with_capacity(total);
    let mut succeeded = 0usize;
    let mut failed = 0usize;

    for (index, (id, activity)) in activity_snapshot.into_iter().enumerate() {
        let item = match activity {
            None => ConvertItem {
                id,
                source_name: "—".to_string(),
                sport_name: "—".to_string(),
                start_ms: 0,
                utc_offset_min: 0,
                success: false,
                path: None,
                error: Some("活动已不在当前库中".to_string()),
            },
            Some(activity) => convert_one(&activity, &output_path, &id),
        };
        if item.success {
            succeeded += 1;
        } else {
            failed += 1;
        }
        let current = Some(item.source_name.clone());
        items.push(item);
        on_progress(ConvertProgress {
            done: index + 1,
            total,
            current,
        });
    }

    Ok(ConvertReport {
        output_dir: output_path.display().to_string(),
        succeeded,
        failed,
        items,
    })
}

fn convert_one(activity: &Activity, output_dir: &Path, id: &str) -> ConvertItem {
    let summary = &activity.summary;
    let make_item = |success: bool, path: Option<String>, error: Option<String>| ConvertItem {
        id: id.to_string(),
        source_name: summary.source_name.clone(),
        sport_name: summary.sport_name.clone(),
        start_ms: summary.start_ms,
        utc_offset_min: summary.utc_offset_min,
        success,
        path,
        error,
    };

    let bytes = match encode_activity(activity) {
        Ok(bytes) => bytes,
        Err(reason) => return make_item(false, None, Some(reason)),
    };
    let spec = sport_spec(summary.sport_id);
    let short_id: String = summary.id.chars().take(8).collect();
    let filename = format!(
        "{}_{}_{}.fit",
        format_filename_time(summary.start_ms, summary.utc_offset_min),
        spec.file_name,
        short_id
    );
    let target = output_dir.join(&filename);
    match write_atomic(&target, &bytes) {
        Ok(()) => make_item(true, Some(target.display().to_string()), None),
        Err(error) => make_item(false, None, Some(format!("写入 FIT 文件失败：{error}"))),
    }
}

fn check_writable(directory: &Path) -> Result<(), String> {
    let probe = directory.join(format!(".huawei2fit-write-test-{}", std::process::id()));
    fs::write(&probe, b"")
        .map_err(|error| format!("输出文件夹不可写：{error}"))
        .and_then(|_| {
            fs::remove_file(&probe).map_err(|error| format!("无法清理写入测试文件：{error}"))
        })
}

fn write_atomic(target: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let parent = target.parent().ok_or_else(|| {
        std::io::Error::new(std::io::ErrorKind::InvalidInput, "输出路径缺少父目录")
    })?;
    let filename = target
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| "activity.fit".to_string());
    let temp = parent.join(format!(".{filename}.{}.tmp", std::process::id()));
    let result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        match fs::rename(&temp, target) {
            Ok(()) => Ok(()),
            Err(error)
                if target.exists()
                    && matches!(
                        error.kind(),
                        std::io::ErrorKind::AlreadyExists | std::io::ErrorKind::PermissionDenied
                    ) =>
            {
                // Some Windows filesystems do not replace an existing target
                // through rename. The Unix path is a single atomic rename.
                fs::remove_file(target)?;
                fs::rename(&temp, target)
            }
            Err(error) => Err(error),
        }
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

#[cfg(target_os = "macos")]
fn reveal_in_file_manager(path: &Path) -> Result<(), String> {
    Command::new("open")
        .arg("-R")
        .arg(path)
        .status()
        .map(|_| ())
        .map_err(|error| format!("无法打开文件管理器：{error}"))
}

#[cfg(target_os = "windows")]
fn reveal_in_file_manager(path: &Path) -> Result<(), String> {
    Command::new("explorer")
        .arg(format!("/select,{}", path.display()))
        .status()
        .map(|_| ())
        .map_err(|error| format!("无法打开文件管理器：{error}"))
}

#[cfg(target_os = "linux")]
fn reveal_in_file_manager(path: &Path) -> Result<(), String> {
    let directory = path.parent().unwrap_or(path);
    Command::new("xdg-open")
        .arg(directory)
        .status()
        .map(|_| ())
        .map_err(|error| format!("无法打开文件管理器：{error}"))
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn reveal_in_file_manager(_path: &Path) -> Result<(), String> {
    Err("当前系统不支持打开文件管理器".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::huawei::parse_file;
    use tempfile::tempdir;

    #[test]
    fn atomic_write_replaces_content_and_leaves_no_temp_file() {
        let directory = tempdir().unwrap();
        let target = directory.path().join("activity.fit");

        write_atomic(&target, b"first").unwrap();
        write_atomic(&target, b"second").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"second");

        let leftovers: Vec<String> = fs::read_dir(directory.path())
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|name| name.starts_with('.') && name.ends_with(".tmp"))
            .collect();
        assert!(
            leftovers.is_empty(),
            "temporary files left behind: {leftovers:?}"
        );
    }

    #[test]
    fn convert_one_names_fit_files_and_overwrites_same_activity() {
        let source =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../examples/huawei-motion-sample.json");
        let activity = parse_file(&source).activities.remove(0);
        let output = tempdir().unwrap();

        let first = convert_one(&activity, output.path(), &activity.summary.id);
        assert!(first.success, "{:?}", first.error);
        let path = PathBuf::from(first.path.as_ref().unwrap());
        assert!(path.exists());
        let name = path.file_name().unwrap().to_string_lossy().to_string();
        assert!(name.starts_with("2026-12-06_0730_Running_"), "{name}");
        assert!(name.ends_with(".fit"), "{name}");

        let first_bytes = fs::read(&path).unwrap();
        fitparser::from_bytes(&first_bytes).expect("written file should be decodable");

        let second = convert_one(&activity, output.path(), &activity.summary.id);
        assert!(second.success);
        assert_eq!(second.path.as_deref(), Some(path.to_str().unwrap()));
        assert_eq!(
            fs::read_dir(output.path()).unwrap().count(),
            1,
            "overwriting must not leave another output or temp file"
        );
    }

    #[test]
    fn import_work_then_convert_work_handles_reimport_and_writes_fit_files() {
        let state = AppState::default();
        let source = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../examples/huawei-motion-sample.json")
            .to_string_lossy()
            .to_string();
        let mut import_progress = Vec::new();

        let first = import_work(&state, vec![source.clone()], |progress| {
            import_progress.push((progress.done, progress.total, progress.activities_found));
        })
        .unwrap();
        assert_eq!(first.added, 2);
        assert_eq!(first.replaced, 0);
        assert_eq!(first.activities.len(), 2);
        assert_eq!(import_progress.last().copied(), Some((1, 1, 2)));

        let second = import_work(&state, vec![source], |_| {}).unwrap();
        assert_eq!(second.added, 0);
        assert_eq!(second.replaced, 2);
        assert_eq!(second.activities.len(), 2);
        assert_eq!(state.summaries().len(), 2);

        let ids: Vec<String> = second
            .activities
            .iter()
            .map(|activity| activity.id.clone())
            .collect();
        let output = tempdir().unwrap();
        let mut convert_progress = Vec::new();
        let report = convert_work(&state, ids, output.path().to_str().unwrap(), |progress| {
            convert_progress.push((progress.done, progress.total))
        })
        .unwrap();

        assert_eq!(report.succeeded, 2);
        assert_eq!(report.failed, 0);
        assert_eq!(convert_progress.first().copied(), Some((0, 2)));
        assert_eq!(convert_progress.last().copied(), Some((2, 2)));
        let output = fs::canonicalize(output.path()).unwrap();
        assert_eq!(report.output_dir, output.display().to_string());
        for item in &report.items {
            assert!(item.success, "{:?}", item.error);
            let path = PathBuf::from(item.path.as_ref().unwrap());
            assert!(path.exists());
            assert!(path.starts_with(&output));
            fitparser::from_bytes(&fs::read(path).unwrap())
                .expect("written FIT should be decodable");
        }
    }
}
