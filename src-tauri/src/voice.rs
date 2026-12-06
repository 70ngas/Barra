use base64::Engine;
use reqwest::multipart::{Form, Part};
use serde_json::Value;
use std::process::Command;

/// Evita que Windows abra una consola visible al lanzar python o powershell.
#[cfg(windows)]
fn hidden(cmd: &mut Command) -> &mut Command {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW)
}

#[cfg(not(windows))]
fn hidden(cmd: &mut Command) -> &mut Command {
    cmd
}

#[tauri::command]
pub async fn transcribe_audio(audio: String) -> Result<String, String> {
    let cfg = crate::load_ai_config();
    let stt_base = if cfg.stt_base_url.trim().is_empty() {
        cfg.base_url.clone()
    } else {
        cfg.stt_base_url.clone()
    };
    let stt_key = if cfg.stt_api_key.trim().is_empty() {
        cfg.api_key.clone()
    } else {
        cfg.stt_api_key.clone()
    };
    if stt_key.trim().is_empty() || stt_base.trim().is_empty() {
        return Err("Falta la clave o la URL base de la API de voz".into());
    }

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(audio)
        .map_err(|e| e.to_string())?;

    let base = stt_base.to_lowercase();
    let default_stt = if base.contains("groq") {
        "whisper-large-v3-turbo"
    } else if base.contains("openai.com") {
        "whisper-1"
    } else {
        // Otros proveedores compatibles: el más extendido es Whisper.
        "whisper-1"
    };
    let stt_model = if cfg.stt_model.trim().is_empty() {
        default_stt.to_string()
    } else {
        cfg.stt_model.trim().to_string()
    };
    let language = if cfg.language.trim().is_empty() {
        "es".to_string()
    } else {
        cfg.language.trim().to_string()
    };

    let form = Form::new()
        .text("model", stt_model.clone())
        .text("language", language)
        .text("response_format", "json")
        .part(
            "file",
            Part::bytes(bytes)
                .file_name("audio.webm")
                .mime_str("audio/webm")
                .map_err(|e| e.to_string())?,
        );

    let url = format!("{}/audio/transcriptions", stt_base.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let response = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", stt_key))
        .multipart(form)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let detail: String = text.chars().take(200).collect();
        if status.as_u16() == 404 {
            return Err(format!(
                "El modelo de voz '{}' no existe en {}",
                stt_model, cfg.base_url
            ));
        }
        if detail.contains("1010") || status.as_u16() == 403 {
            return Err("La API bloqueó la transcripción (Cloudflare 1010). Prueba con otro proveedor o usa el dictado del navegador.".into());
        }
        return Err(format!("API {}: {}", status, detail));
    }

    let body: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    body["text"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "Transcripción vacía".into())
}

fn number_words(n: u32) -> String {
    let ones = [
        "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
    ];
    let teens = [
        "diez",
        "once",
        "doce",
        "trece",
        "catorce",
        "quince",
        "dieciséis",
        "diecisiete",
        "dieciocho",
        "diecinueve",
    ];
    let tens = ["veinte", "treinta", "cuarenta", "cincuenta", "sesenta"];
    if n < 10 {
        return ones[n as usize].to_string();
    }
    if n < 20 {
        return teens[(n - 10) as usize].to_string();
    }
    if n < 30 {
        return if n == 20 {
            "veinte".to_string()
        } else {
            format!("veinti{}", ones[(n - 20) as usize])
        };
    }
    let t = (n / 10 - 2) as usize;
    let u = n % 10;
    if u == 0 {
        tens[t].to_string()
    } else {
        format!("{} y {}", tens[t], ones[u as usize])
    }
}

fn speakable(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_ascii_digit() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_digit() && i - start < 2 {
                i += 1;
            }
            if i + 2 < chars.len()
                && chars[i] == ':'
                && chars[i + 1].is_ascii_digit()
                && chars[i + 2].is_ascii_digit()
            {
                let hour: u32 = chars[start..i]
                    .iter()
                    .collect::<String>()
                    .parse()
                    .unwrap_or(0);
                let minute: u32 = chars[i + 1..i + 3]
                    .iter()
                    .collect::<String>()
                    .parse()
                    .unwrap_or(0);
                out.push_str(&format!(
                    "{} y {}",
                    number_words(hour),
                    number_words(minute)
                ));
                i += 3;
                continue;
            }
            out.extend(chars[start..i].iter());
            continue;
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

/// Carpeta dedicada a los audios temporales de la voz.
fn voice_dir() -> std::path::PathBuf {
    let dir = std::env::temp_dir().join("barra-voice");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn clean_voice_dir() {
    if let Ok(entries) = std::fs::read_dir(voice_dir()) {
        for entry in entries.flatten() {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

/// Limpia los temporales de voz, incluidos los de versiones anteriores
/// que escribían directamente en %TEMP%. Se llama al arrancar la app.
pub fn clean_voice_files() {
    clean_voice_dir();
    if let Ok(entries) = std::fs::read_dir(std::env::temp_dir()) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("barra_voice") {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
}

/// Genera un mp3 con edge-tts y devuelve su ruta temporal.
fn synth_to_mp3(text: &str) -> Result<std::path::PathBuf, String> {
    let spoken = speakable(text);
    let dir = voice_dir();
    clean_voice_dir();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let txt = dir.join(format!("barra-voice-{}.txt", stamp));
    let mp3 = dir.join(format!("barra-voice-{}.mp3", stamp));
    std::fs::write(&txt, spoken.as_bytes()).map_err(|e| e.to_string())?;

    let cfg = crate::load_ai_config();
    let voice = if cfg.tts_voice.trim().is_empty() {
        "es-ES-XimenaNeural".to_string()
    } else {
        cfg.tts_voice.trim().to_string()
    };
    let rate = if cfg.tts_rate.trim().is_empty() {
        "-8%".to_string()
    } else {
        cfg.tts_rate.trim().to_string()
    };
    let pitch = if cfg.tts_pitch.trim().is_empty() {
        "+0Hz".to_string()
    } else {
        cfg.tts_pitch.trim().to_string()
    };
    let txt_s = txt.to_str().ok_or("ruta de texto no válida")?;
    let mp3_s = mp3.to_str().ok_or("ruta de audio no válida")?;
    let rate_arg = format!("--rate={}", rate);
    let pitch_arg = format!("--pitch={}", pitch);
    let mut py = Command::new("python");
    py.args([
        "-m", "edge_tts", "--voice", voice.as_str(),
        rate_arg.as_str(),
        pitch_arg.as_str(),
        "--volume=+0%",
        "-f", txt_s,
        "--write-media", mp3_s,
        "--no-progress",
    ]);
    hidden(&mut py);
    let generated = py
        .status()
        .map_err(|e| format!("No se pudo ejecutar edge-tts: {}", e))?;
    let _ = std::fs::remove_file(&txt);
    if !generated.success() || !mp3.exists() {
        return Err("No se pudo generar la voz".into());
    }
    Ok(mp3)
}

/// Sintetiza y devuelve el mp3 en base64 para reproducirlo dentro de la app.
#[tauri::command]
pub fn speak(text: String) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let mp3 = synth_to_mp3(&text)?;
    let bytes = std::fs::read(&mp3);
    let _ = std::fs::remove_file(&mp3);
    let bytes = bytes.map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("Audio vacío".into());
    }
    Ok(STANDARD.encode(bytes))
}

/// Respaldo: deja que el reproductor predeterminado de Windows abra el mp3.
#[tauri::command]
pub fn speak_external(text: String) -> Result<(), String> {
    let mp3 = synth_to_mp3(&text)?;
    let mut player = Command::new("powershell");
    player.args([
        "-NoProfile",
        "-Command",
        &format!("Start-Process -FilePath '{}'", mp3.display()),
    ]);
    hidden(&mut player);
    player
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_under_ten() {
        assert_eq!(number_words(0), "cero");
        assert_eq!(number_words(7), "siete");
    }

    #[test]
    fn numbers_teens_and_tens() {
        assert_eq!(number_words(15), "quince");
        assert_eq!(number_words(20), "veinte");
        assert_eq!(number_words(21), "veintiuno");
        assert_eq!(number_words(30), "treinta");
        assert_eq!(number_words(45), "cuarenta y cinco");
    }

    #[test]
    fn speakable_converts_times() {
        assert_eq!(speakable("Son las 17:30."), "Son las diecisiete y treinta.");
        assert_eq!(speakable("A las 09:00"), "A las nueve y cero");
    }

    #[test]
    fn speakable_keeps_other_text() {
        assert_eq!(speakable("Hola mundo"), "Hola mundo");
    }

    #[test]
    fn clean_voice_files_removes_leftovers() {
        let dir = voice_dir();
        let current = dir.join("barra-voice-test.mp3");
        std::fs::write(&current, b"x").unwrap();
        let legacy = std::env::temp_dir().join("barra_voice_test_tmp.mp3");
        std::fs::write(&legacy, b"x").unwrap();
        clean_voice_files();
        assert!(!current.exists());
        assert!(!legacy.exists());
    }
}
