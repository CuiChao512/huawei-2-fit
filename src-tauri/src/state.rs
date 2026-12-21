use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};

use crate::model::{Activity, ActivitySummary};

#[derive(Clone, Default)]
pub struct AppState {
    pub activities: Arc<RwLock<BTreeMap<String, Arc<Activity>>>>,
    pub busy: Arc<AtomicBool>,
    pub last_output: Arc<Mutex<Option<PathBuf>>>,
}

pub struct BusyGuard {
    flag: Arc<AtomicBool>,
}

impl Drop for BusyGuard {
    fn drop(&mut self) {
        self.flag.store(false, Ordering::Release);
    }
}

impl AppState {
    pub fn try_busy(&self) -> Result<BusyGuard, String> {
        self.busy
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| BusyGuard {
                flag: Arc::clone(&self.busy),
            })
            .map_err(|_| "已有导入或转换任务正在进行，请稍候".to_string())
    }

    pub fn summaries(&self) -> Vec<ActivitySummary> {
        let guard = self
            .activities
            .read()
            .unwrap_or_else(|error| error.into_inner());
        let mut summaries: Vec<ActivitySummary> = guard
            .values()
            .map(|activity| activity.summary.clone())
            .collect();
        summaries.sort_by(|a, b| b.start_ms.cmp(&a.start_ms).then_with(|| b.id.cmp(&a.id)));
        summaries
    }
}
