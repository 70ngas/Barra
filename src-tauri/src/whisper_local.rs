//! Transcripción local con whisper.cpp (whisper-rs), sin API ni Python.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

const MODELS: &[(&str, &str, &str, &str)] = &[
    // (id, url, tamaño_aprox_mb, descripción)
    ("tiny",   "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",   "75",  "Más rápido, precisión básica"),
    ("base",   "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",   "142", "Equilibrio velocidad/precisión"),
    ("small",  "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",  "466", "Buena precisión, más lento"),
    ("medium", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin", "1500","Mejor precisión, requiere +4GB RAM"),
];

#[derive(Debug, Clone, Serialize)]
pub struct WhisperModelInfo {
    pub id: String,
    pub installed: bool,
    pub bytes: u64,
    pub size_mb: String,
    pub description: String,
}

fn models_dir() -> PathBuf {
    let base = std::env::var("APPDATA")
        .unwrap_or_else(|_| std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    PathBuf::from(base).join("barra").join("models")
}

fn model_path(id: &str) -> PathBuf {
    let safe = MODELS.iter().find(|(key, _, _, _)| *key == id).map(|(key, _, _, _)| *key).unwrap_or("tiny");
    models_dir().join(format!("ggml-{}.bin", safe))
}

#[tauri::command]
pub fn list_whisper_models() -> Vec<WhisperModelInfo> {
    MODELS
        .iter()
        .map(|(id, _, size_mb, description)| {
            let path = model_path(id);
            let meta = std::fs::metadata(&path).ok();
            WhisperModelInfo {
                id: (*id).to_string(),
                installed: meta.is_some(),
                bytes: meta.map(|m| m.len()).unwrap_or(0),
                size_mb: (*size_mb).to_string(),
                description: (*description).to_string(),
            }
        })
        .collect()
}

#[tauri::command]
pub async fn download_whisper_model(id: String) -> Result<(), String> {
    let url = MODELS
        .iter()
        .find(|(key, _, _, _)| *key == id)
        .map(|(_, url, _, _)| *url)
        .ok_or_else(|| "Modelo de voz desconocido".to_string())?;
    let path = model_path(&id);
    std::fs::create_dir_all(models_dir()).map_err(|e| e.to_string())?;
    let response = reqwest::Client::new()
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("No se pudo descargar el modelo: {}", response.status()));
    }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() < 1024 {
        return Err("La descarga del modelo está vacía".into());
    }
    let tmp = path.with_extension("download");
    std::fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

// El modelo se carga bajo demanda para una transcripción y se libera al terminar (UnloadWhisperOnDrop).
static CONTEXTS: OnceLock<Mutex<std::collections::HashMap<String, Arc<Mutex<whisper_rs::WhisperContext>>>>> = OnceLock::new();

fn clear_whisper_contexts() {
    if let Some(map) = CONTEXTS.get() {
        if let Ok(mut cache) = map.lock() {
            cache.clear();
        }
    }
}

/// Libera el modelo al salir del scope, también si la transcripción falla.
struct UnloadWhisperOnDrop;

impl Drop for UnloadWhisperOnDrop {
    fn drop(&mut self) {
        clear_whisper_contexts();
    }
}

/// Devuelve a Windows las páginas que el modelo ocupaba. Sin esto el
/// asignador las retiene y el Administrador de tareas sigue mostrando
/// cientos de MB aunque el contexto ya se haya liberado.
fn trim_working_set() {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::ProcessStatus::K32EmptyWorkingSet;
        use windows::Win32::System::Threading::GetCurrentProcess;
        let _ = K32EmptyWorkingSet(GetCurrentProcess());
    }
}

fn context(model_id: &str) -> Result<Arc<Mutex<whisper_rs::WhisperContext>>, String> {
    eprintln!("[WHISPER DEBUG] loading model: {}", model_id);
    let map = CONTEXTS.get_or_init(|| Mutex::new(std::collections::HashMap::new()));
    if let Ok(cache) = map.lock() {
        if let Some(ctx) = cache.get(model_id) {
            return Ok(ctx.clone());
        }
    }
    let path = model_path(model_id);
    if !Path::new(&path).exists() {
        return Err("El modelo local no está descargado".into());
    }
    let path_s = path.to_string_lossy().to_string();
    let ctx = whisper_rs::WhisperContext::new_with_params(
        &path_s,
        whisper_rs::WhisperContextParameters::default(),
    )
    .map_err(|e| format!("No se pudo cargar el modelo local: {}", e))?;
    let ctx = Arc::new(Mutex::new(ctx));
    if let Ok(mut cache) = map.lock() {
        cache.insert(model_id.to_string(), ctx.clone());
    }
    Ok(ctx)
}

fn clean_whisper_text(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_lowercase();
    if lower == "[blank_audio]"
        || lower == "(blank audio)"
        || lower == "[silence]"
        || lower == "(silence)"
        || lower == "[silencio]"
        || lower == "(silencio)"
    {
        return String::new();
    }
    trimmed.to_string()
}

/// Transcribe PCM f32 mono a 16 kHz con el modelo local.
#[tauri::command]
pub async fn transcribe_local(pcm_b64: String, model_id: String, lang: String) -> Result<String, String> {
    eprintln!("[WHISPER DEBUG] transcribe_local called with model_id: {}", model_id);
    tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine as _;

        let raw = base64::engine::general_purpose::STANDARD
            .decode(&pcm_b64)
            .map_err(|e| e.to_string())?;
        if raw.len() < 512 {
            return Err("Audio demasiado corto".into());
        }
        let samples: Vec<f32> = raw
            .chunks_exact(4)
            .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
            .collect();

        let text = transcribe_with_model(&model_id, &lang, &samples);
        clear_whisper_contexts();
        trim_working_set();
        text
    })
    .await
    .map_err(|e| e.to_string())?
}

fn transcribe_with_model(model_id: &str, lang: &str, samples: &[f32]) -> Result<String, String> {
    let ctx = context(model_id)?;
    let _unload = UnloadWhisperOnDrop;
    let guard = ctx.lock().map_err(|e| e.to_string())?;
    let mut state = guard.create_state().map_err(|e| e.to_string())?;

    let mut params = whisper_rs::FullParams::new(whisper_rs::SamplingStrategy::Greedy { best_of: 1 });
    params.set_n_threads(std::thread::available_parallelism().map(|n| n.get().min(4)).unwrap_or(4) as i32); // PC modesto: no saturar
    params.set_no_timestamps(true);
    params.set_single_segment(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    let language = lang.trim();
    if language.is_empty() || language.eq_ignore_ascii_case("auto") {
        params.set_detect_language(true);
    } else {
        params.set_language(Some(language));
    }

    state
        .full(params, samples)
        .map_err(|e| format!("No se pudo transcribir: {}", e))?;

    let mut text = String::new();
    for seg in state.as_iter() {
        text.push_str(&seg.to_string());
        text.push(' ');
    }
    Ok(clean_whisper_text(&text))
}

#[tauri::command]
pub fn delete_whisper_model(id: String) -> Result<(), String> {
    let path = model_path(&id);
    if path.exists() {
        std::fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine as _;

    #[test]
    fn model_paths_are_safe_and_listed() {
        assert!(model_path("tiny").ends_with("ggml-tiny.bin"));
        assert!(model_path("../../mal").ends_with("ggml-tiny.bin"));
        let list = list_whisper_models();
        assert_eq!(list.len(), 4);
        assert_eq!(list[0].id, "tiny");
        assert_eq!(list[1].id, "base");
        assert_eq!(list[2].id, "small");
        assert_eq!(list[3].id, "medium");
    }

    #[test]
    fn pcm_decodes_little_endian_f32() {
        let bytes: Vec<u8> = [0.0f32, 0.5f32, -0.5f32]
            .iter()
            .flat_map(|f| f.to_le_bytes())
            .collect();
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        let raw = base64::engine::general_purpose::STANDARD.decode(&b64).unwrap();
        let samples: Vec<f32> = raw
            .chunks_exact(4)
            .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
            .collect();
        assert_eq!(samples, vec![0.0, 0.5, -0.5]);
    }
}
