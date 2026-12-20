use base64::Engine;
use reqwest::multipart::{Form, Part};
use serde_json::Value;
use std::process::Command;

#[tauri::command]
pub async fn transcribe_audio(
    audio: String,
    model: Option<String>,
    base_url: Option<String>,
    api_key: Option<String>,
    language: Option<String>,
) -> Result<String, String> {
    let cfg = crate::load_ai_config();
    let pick = |opt: Option<String>, fallback: &str| -> String {
        opt.map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| fallback.trim().to_string())
    };
    let stt_base = pick(
        base_url,
        if cfg.stt_base_url.trim().is_empty() {
            &cfg.base_url
        } else {
            &cfg.stt_base_url
        },
    );
    let stt_key = pick(
        api_key,
        if cfg.stt_api_key.trim().is_empty() {
            &cfg.api_key
        } else {
            &cfg.stt_api_key
        },
    );
    if stt_base.is_empty() {
        return Err("Falta la URL base de la API de voz".into());
    }

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(audio)
        .map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("Audio vacío".into());
    }

    let stt_model = pick(model, &cfg.stt_model);
    if stt_model.is_empty() {
        return Err("Falta el modelo de transcripción de voz".into());
    }
    let stt_lang = pick(language, &cfg.language);

    let mut form = Form::new()
        .text("model", stt_model.clone())
        .text("response_format", "json");
    // Sin idioma configurado, el proveedor detecta el idioma solo.
    if !stt_lang.is_empty() {
        form = form.text("language", stt_lang);
    }
    let form = form.part(
        "file",
        Part::bytes(bytes)
            .file_name("audio.wav")
            .mime_str("audio/wav")
            .map_err(|e| e.to_string())?,
    );

    let url = format!("{}/audio/transcriptions", stt_base.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let mut request = client.post(&url);
    // Los servidores locales de transcripción no piden clave.
    if !stt_key.is_empty() {
        request = request.header("Authorization", format!("Bearer {}", stt_key));
    }
    let response = request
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
                stt_model, stt_base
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

fn speakable_for_lang(text: &str, lang: Option<&str>) -> String {
    // Las horas solo se pasan a palabras en español; en inglés la voz
    // neuronal ya lee «17:30» correctamente y no debe sonar en español.
    let is_en = lang
        .map(|l| l.trim().to_ascii_lowercase())
        .map(|l| l == "en" || l.starts_with("en-"))
        .unwrap_or(false);
    if is_en {
        return text.to_string();
    }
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
    let configured = std::env::var("BARRA_VOICE_DIR")
        .ok()
        .filter(|s| !s.trim().is_empty());
    let dir = configured
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("barra-voice"));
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

fn run_edge_tts(args: &[&str]) -> Result<std::process::ExitStatus, String> {
    let mut py = Command::new("python");
    py.args(args);
    crate::quiet::hidden(&mut py);
    match py.status() {
        Ok(status) => Ok(status),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            let mut launcher = Command::new("py");
            launcher.arg("-3");
            launcher.args(args);
            crate::quiet::hidden(&mut launcher);
            launcher
                .status()
                .map_err(|e| format!("No se pudo ejecutar edge-tts: {}", e))
        }
        Err(e) => Err(format!("No se pudo ejecutar edge-tts: {}", e)),
    }
}

/// Elige la voz según el idioma que se va a hablar. Una voz del idioma
/// contrario (guardada o pasada como override) nunca se usa: mandan la
/// voz guardada de ese idioma y, si tampoco encaja, la predeterminada.
/// «browser» se respeta en ambos idiomas (la trata el llamador).
fn pick_voice(
    voice_override: Option<&str>,
    stored_es: &str,
    stored_en: &str,
    lang: Option<&str>,
) -> String {
    let is_en = lang
        .map(|l| l.trim().to_ascii_lowercase())
        .map(|l| l == "en" || l.starts_with("en-"))
        .unwrap_or(false);
    let prefix = if is_en { "en-" } else { "es-" };
    let default_voice = if is_en {
        "en-US-AriaNeural"
    } else {
        "es-ES-XimenaNeural"
    };
    let stored = if is_en { stored_en } else { stored_es }.trim();
    let fits = |voice: &str| {
        voice.eq_ignore_ascii_case("browser")
            || voice.to_ascii_lowercase().starts_with(prefix)
    };
    let candidate = voice_override
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(stored);
    if fits(candidate) {
        return candidate.to_string();
    }
    if fits(stored) {
        return stored.to_string();
    }
    default_voice.to_string()
}

/// Genera un mp3 con edge-tts y devuelve su ruta temporal.
fn synth_to_mp3(
    text: &str,
    voice_override: Option<&str>,
    rate_override: Option<&str>,
    pitch_override: Option<&str>,
    lang_override: Option<&str>,
) -> Result<std::path::PathBuf, String> {
    let spoken = speakable_for_lang(text, lang_override);
    let dir = voice_dir();
    clean_voice_dir();
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let txt = dir.join(format!("barra-voice-{}.txt", stamp));
    let mp3 = dir.join(format!("barra-voice-{}.mp3", stamp));

    let cfg = crate::load_ai_config();
    let pick = |ov: Option<&str>, stored: &str, default: &str| -> String {
        ov.map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| {
                let s = stored.trim();
                if s.is_empty() {
                    default.to_string()
                } else {
                    s.to_string()
                }
            })
    };
    // Voz por idioma: una voz guardada que ya no existe (p. ej. de un
    // prototipo) o del idioma contrario cae a la guardada de ese idioma
    // o a la predeterminada, en vez de fallar y sonar la del navegador.
    let voice = pick_voice(
        voice_override,
        &cfg.tts_voice_es,
        &cfg.tts_voice_en,
        lang_override,
    );
    if voice.eq_ignore_ascii_case("browser") {
        return Err("browser-tts".into());
    }
    let rate = pick(rate_override, &cfg.tts_rate, "-8%");
    let pitch = pick(pitch_override, &cfg.tts_pitch, "+0Hz");

    std::fs::write(&txt, spoken.as_bytes()).map_err(|e| e.to_string())?;

    let txt_s = txt.to_str().ok_or("ruta de texto no válida")?;
    let mp3_s = mp3.to_str().ok_or("ruta de audio no válida")?;
    let rate_arg = format!("--rate={}", rate);
    let pitch_arg = format!("--pitch={}", pitch);
    let generated = run_edge_tts(&[
        "-m",
        "edge_tts",
        "--voice",
        voice.as_str(),
        "--volume=+0%",
        "-f",
        txt_s,
        "--write-media",
        mp3_s,
        "--no-progress",
        rate_arg.as_str(),
        pitch_arg.as_str(),
    ]);
    let _ = std::fs::remove_file(&txt);
    let status = generated?;
    if !status.success() || !mp3.exists() {
        return Err("No se pudo generar la voz".into());
    }
    Ok(mp3)
}

/// Sintetiza y devuelve el mp3 en base64 para reproducirlo dentro de la app.
#[tauri::command]
pub async fn speak(
    text: String,
    voice: Option<String>,
    rate: Option<String>,
    pitch: Option<String>,
    lang: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use base64::{engine::general_purpose::STANDARD, Engine as _};
        let mp3 = synth_to_mp3(
            &text,
            voice.as_deref(),
            rate.as_deref(),
            pitch.as_deref(),
            lang.as_deref(),
        )?;
        let bytes = std::fs::read(&mp3);
        let _ = std::fs::remove_file(&mp3);
        let bytes = bytes.map_err(|e| e.to_string())?;
        if bytes.is_empty() {
            return Err("Audio vacío".into());
        }
        Ok(STANDARD.encode(bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Respaldo: deja que el reproductor predeterminado de Windows abra el mp3.
#[tauri::command]
pub async fn speak_external(
    text: String,
    voice: Option<String>,
    rate: Option<String>,
    pitch: Option<String>,
    lang: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mp3 = synth_to_mp3(
            &text,
            voice.as_deref(),
            rate.as_deref(),
            pitch.as_deref(),
            lang.as_deref(),
        )?;
        let mut player = Command::new("powershell");
        player.args([
            "-NoProfile",
            "-Command",
            &format!("Start-Process -FilePath '{}'", mp3.display()),
        ]);
        crate::quiet::hidden(&mut player);
        player.spawn().map_err(|e| e.to_string())?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Último respaldo local en Windows usando System.Speech (sin conexión ni navegador).
#[tauri::command]
pub async fn speak_sapi(text: String, lang: Option<String>) -> Result<(), String> {
    let spoken = speakable_for_lang(&text, lang.as_deref());
    tauri::async_runtime::spawn_blocking(move || {
        let dir = voice_dir();
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let txt = dir.join(format!("barra-sapi-{}.txt", stamp));
        std::fs::write(&txt, spoken.as_bytes()).map_err(|e| e.to_string())?;
        let txt_s = txt.to_string_lossy().replace('\'', "''");
        let ps = format!(
            "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $t = Get-Content -Raw -Encoding UTF8 -Path '{}'; $s.Speak($t)",
            txt_s
        );
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-Command", &ps]);
        crate::quiet::hidden(&mut cmd);
        let status = cmd.status().map_err(|e| e.to_string())?;
        let _ = std::fs::remove_file(&txt);
        if !status.success() {
            return Err("No se pudo generar la voz".into());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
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
        assert_eq!(speakable_for_lang("Son las 17:30.", None), "Son las diecisiete y treinta.");
        assert_eq!(speakable_for_lang("A las 09:00", Some("es")), "A las nueve y cero");
    }

    #[test]
    fn speakable_keeps_other_text() {
        assert_eq!(speakable_for_lang("Hola mundo", Some("es")), "Hola mundo");
    }

    #[test]
    fn speakable_does_not_convert_times_in_english() {
        assert_eq!(speakable_for_lang("At 17:30", Some("en")), "At 17:30");
        assert_eq!(
            speakable_for_lang("Son las 17:30", Some("es")),
            "Son las diecisiete y treinta"
        );
    }

    #[test]
    fn pick_voice_uses_the_voice_of_the_spoken_language() {
        let es = "es-ES-XimenaNeural";
        let en = "en-US-AriaNeural";
        // Sin override manda la guardada del idioma que se habla.
        assert_eq!(pick_voice(None, es, en, Some("es")), es);
        assert_eq!(pick_voice(None, es, en, Some("en")), en);
        // Un override del idioma contrario se ignora, no se lee con acento.
        assert_eq!(pick_voice(Some(es), es, en, Some("en")), en);
        assert_eq!(pick_voice(Some(en), es, en, Some("es")), es);
        // Un override del idioma correcto sí se respeta.
        assert_eq!(
            pick_voice(Some("es-ES-ElviraNeural"), es, en, Some("es")),
            "es-ES-ElviraNeural"
        );
        // «browser» se respeta en ambos idiomas.
        assert_eq!(pick_voice(Some("browser"), es, en, Some("en")), "browser");
    }

    #[test]
    fn clean_voice_files_removes_leftovers() {
        let dir = std::env::current_dir().unwrap().join("target/test-tmp/voice");
        let _ = std::fs::remove_dir_all(&dir);
        std::env::set_var("BARRA_VOICE_DIR", &dir);
        let dir = voice_dir();
        let current = dir.join("barra-voice-test.mp3");
        std::fs::write(&current, b"x").unwrap();
        let legacy = dir.join("barra_voice_test_tmp.mp3");
        std::fs::write(&legacy, b"x").unwrap();
        clean_voice_files();
        assert!(!current.exists());
        assert!(!legacy.exists());
        std::env::remove_var("BARRA_VOICE_DIR");
    }
}
