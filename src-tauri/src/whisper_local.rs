//! Transcripción local con whisper.cpp (whisper-rs), sin API ni Python.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

const MODELS: &[(&str, &str)] = &[
    ("tiny", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin"),
    ("base", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin"),
    ("small", "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin"),
];

#[derive(Debug, Clone, Serialize)]
pub struct WhisperModelInfo {
    pub id: String,
    pub installed: bool,
    pub bytes: u64,
}

fn models_dir() -> PathBuf {
    let base = std::env::var("APPDATA")
        .unwrap_or_else(|_| std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    PathBuf::from(base).join("barra").join("models")
}

fn model_path(id: &str) -> PathBuf {
    let safe = MODELS.iter().find(|(key, _)| *key == id).map(|(key, _)| *key).unwrap_or("base");
    models_dir().join(format!("ggml-{}.bin", safe))
}

#[tauri::command]
pub fn list_whisper_models() -> Vec<WhisperModelInfo> {
    MODELS
        .iter()
        .map(|(id, _)| {
            let path = model_path(id);
            let meta = std::fs::metadata(&path).ok();
            WhisperModelInfo {
                id: (*id).to_string(),
                installed: meta.is_some(),
                bytes: meta.map(|m| m.len()).unwrap_or(0),
            }
        })
        .collect()
}

#[tauri::command]
pub async fn download_whisper_model(id: String) -> Result<(), String> {
    let url = MODELS
        .iter()
        .find(|(key, _)| *key == id)
        .map(|(_, url)| *url)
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

// Cachés de contexto por modelo: cargar un modelo es caro, se reutiliza mientras no cambie.
static CONTEXTS: OnceLock<Mutex<std::collections::HashMap<String, Arc<Mutex<whisper_rs::WhisperContext>>>>> = OnceLock::new();

fn context(model_id: &str) -> Result<Arc<Mutex<whisper_rs::WhisperContext>>, String> {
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

        let ctx = context(&model_id)?;
        let guard = ctx.lock().map_err(|e| e.to_string())?;
        let mut state = guard.create_state().map_err(|e| e.to_string())?;

        let mut params = whisper_rs::FullParams::new(whisper_rs::SamplingStrategy::Greedy { best_of: 1 });
        params.set_n_threads(std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4) as i32);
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
            .full(params, &samples)
            .map_err(|e| format!("No se pudo transcribir: {}", e))?;

        let mut text = String::new();
        for seg in state.as_iter() {
            text.push_str(&seg.to_string());
            text.push(' ');
        }
        Ok(clean_whisper_text(&text))
    })
    .await
    .map_err(|e| e.to_string())?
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
        assert!(model_path("../../mal").ends_with("ggml-base.bin"));
        let list = list_whisper_models();
        assert_eq!(list.len(), 3);
        assert!(list.iter().any(|m| m.id == "tiny"));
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
