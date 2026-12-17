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

/// Libera el modelo Whisper de memoria y devuelve páginas a Windows.
#[tauri::command]
pub fn unload_whisper_model() {
    clear_whisper_contexts();
    trim_working_set();
}

/// Transcribe PCM f32 mono a 16 kHz con el modelo local.
#[tauri::command]
pub async fn transcribe_local(
    pcm_b64: String,
    model_id: String,
    lang: String,
    keep_loaded: Option<bool>,
) -> Result<String, String> {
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

        let trimmed = match trim_silence(&samples) {
            Some(s) => s,
            None => return Err("No se detectó voz en el audio".into()),
        };
        let processed = preprocess_audio(trimmed);

        let keep = keep_loaded.unwrap_or(false);
        let text = transcribe_with_model(&model_id, &lang, &processed, keep);
        if !keep {
            clear_whisper_contexts();
            trim_working_set();
        }
        text
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Recorta silencios inicial y final (16 kHz mono f32) usando energía RMS por tramas de 20 ms.
/// Devuelve `None` si no se detecta voz suficiente, evitando cargar Whisper innecesariamente.
fn trim_silence(samples: &[f32]) -> Option<&[f32]> {
    const FRAME_LEN: usize = 320; // 20 ms a 16 kHz
    const PAD_SAMPLES: usize = 2400; // 150 ms de margen antes y después
    const RMS_THRESHOLD: f32 = 0.008;

    if samples.len() < FRAME_LEN {
        return None;
    }

    let mut first_voiced: Option<usize> = None;
    let mut last_voiced: Option<usize> = None;

    for (idx, frame) in samples.chunks_exact(FRAME_LEN).enumerate() {
        let sum_sq: f32 = frame.iter().map(|s| s * s).sum();
        let rms = (sum_sq / FRAME_LEN as f32).sqrt();
        if rms >= RMS_THRESHOLD {
            if first_voiced.is_none() {
                first_voiced = Some(idx);
            }
            last_voiced = Some(idx);
        }
    }

    let (first, last) = match (first_voiced, last_voiced) {
        (Some(f), Some(l)) => (f, l),
        _ => return None,
    };

    let start = (first * FRAME_LEN).saturating_sub(PAD_SAMPLES);
    let end = ((last + 1) * FRAME_LEN + PAD_SAMPLES).min(samples.len());
    if end <= start {
        return None;
    }
    Some(&samples[start..end])
}

/// Aplica un filtro paso-alto (~80 Hz a 16 kHz) para eliminar zumbidos graves y offset DC,
/// y normaliza picos bajos para mejorar la transcripción en micrófonos de portátil.
fn preprocess_audio(samples: &[f32]) -> Vec<f32> {
    if samples.is_empty() {
        return Vec::new();
    }
    const ALPHA: f32 = 0.969;
    let mut out = Vec::with_capacity(samples.len());
    let mut prev_x = samples[0];
    let mut prev_y = 0.0f32;
    let mut peak = 0.0f32;

    for &x in samples {
        let y = ALPHA * (prev_y + x - prev_x);
        prev_x = x;
        prev_y = y;
        peak = peak.max(y.abs());
        out.push(y);
    }

    if peak > 1e-4 && peak < 0.5 {
        let gain = (0.85 / peak).min(10.0);
        for s in &mut out {
            *s = (*s * gain).clamp(-1.0, 1.0);
        }
    }
    out
}

fn transcribe_with_model(
    model_id: &str,
    lang: &str,
    samples: &[f32],
    keep_loaded: bool,
) -> Result<String, String> {
    let ctx = context(model_id)?;
    let _unload = if keep_loaded { None } else { Some(UnloadWhisperOnDrop) };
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

    #[test]
    fn trim_silence_rejects_empty_or_silent_audio() {
        assert!(trim_silence(&[]).is_none());
        let silence = vec![0.001f32; 16000];
        assert!(trim_silence(&silence).is_none());
    }

    #[test]
    fn trim_silence_keeps_voiced_segment_with_padding() {
        let mut audio = vec![0.0f32; 16000]; // 1 s de silencio
        // 0.2 s de voz en el centro (índices 8000..11200)
        for s in &mut audio[8000..11200] {
            *s = 0.05;
        }
        let trimmed = trim_silence(&audio).expect("debe detectar voz");
        // Debe ser más corto que el original pero mayor que el segmento de voz puro
        assert!(trimmed.len() < audio.len());
        assert!(trimmed.len() >= 3200);
    }

    #[test]
    fn preprocess_audio_removes_dc_and_normalizes_quiet_signal() {
        // Señal con offset DC constante (0.3) + tono suave
        let input: Vec<f32> = (0..1000)
            .map(|i| 0.3 + 0.02 * ((i as f32) * 0.2).sin())
            .collect();
        let out = preprocess_audio(&input);
        assert_eq!(out.len(), input.len());
        let mean: f32 = out.iter().sum::<f32>() / out.len() as f32;
        assert!(mean.abs() < 0.05);
        let peak = out.iter().map(|s| s.abs()).fold(0.0f32, f32::max);
        assert!(peak > 0.5 && peak <= 1.0);
    }
}
