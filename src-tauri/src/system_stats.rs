use serde::Serialize;
use std::sync::{Arc, Mutex, OnceLock};
use sysinfo::{Gpus, System};

#[derive(Debug, Clone, Serialize, Default)]
pub struct GpuInfo {
    pub name: String,
    pub usage: f32,
    pub used_gb: f32,
    pub total_gb: f32,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct SystemStats {
    pub cpu: f32,
    pub ram: f32,
    pub ram_used_gb: f32,
    pub ram_total_gb: f32,
    pub gpus: Vec<GpuInfo>,
}

static STATS_CACHE: OnceLock<Arc<Mutex<SystemStats>>> = OnceLock::new();

fn sample_gpus(gpus: &mut Option<Gpus>) -> Vec<GpuInfo> {
    if gpus.is_none() {
        *gpus = Gpus::new_with_refreshed_list().ok();
        return Vec::new();
    }
    let Some(g) = gpus.as_mut() else {
        return Vec::new();
    };
    g.refresh(false);

    let gb = 1024.0 * 1024.0 * 1024.0;
    let mut result = Vec::new();
    for gpu in &*g {
        let name = gpu
            .model()
            .or_else(|| gpu.vendor())
            .unwrap_or("GPU")
            .to_string();
        result.push(GpuInfo {
            name,
            usage: (gpu.usage().unwrap_or(0.0) * 10.0).round() / 10.0,
            used_gb: gpu.used_memory().unwrap_or(0) as f32 / gb as f32,
            total_gb: gpu.total_memory().unwrap_or(0) as f32 / gb as f32,
        });
    }
    result
}

fn ensure_sampler() -> &'static Arc<Mutex<SystemStats>> {
    STATS_CACHE.get_or_init(|| {
        let cache = Arc::new(Mutex::new(SystemStats::default()));
        let worker_cache = Arc::clone(&cache);

        std::thread::spawn(move || {
            let mut system = System::new().expect("no se pudo inicializar sysinfo");
            let mut gpus = Gpus::new_with_refreshed_list().ok();
            let gb = 1024.0 * 1024.0 * 1024.0;

            loop {
                system.refresh_cpu_usage();
                system.refresh_memory();

                let cpu = system.global_cpu_usage();
                let used = system.used_memory() as f64;
                let total = system.total_memory() as f64;
                let ram = if total > 0.0 {
                    (used / total * 100.0) as f32
                } else {
                    0.0
                };

                let gpu_list = sample_gpus(&mut gpus);

                let snapshot = SystemStats {
                    cpu: (cpu * 10.0).round() / 10.0,
                    ram: (ram * 10.0).round() / 10.0,
                    ram_used_gb: (used / gb) as f32,
                    ram_total_gb: (total / gb) as f32,
                    gpus: gpu_list,
                };

                if let Ok(mut guard) = worker_cache.lock() {
                    *guard = snapshot;
                }

                std::thread::sleep(std::time::Duration::from_millis(1400));
            }
        });

        cache
    })
}

#[tauri::command]
pub fn get_system_stats() -> SystemStats {
    let cache = ensure_sampler();
    cache.lock().map(|g| g.clone()).unwrap_or_default()
}
