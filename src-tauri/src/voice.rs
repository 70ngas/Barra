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

/// Genera un mp3 con edge-tts y devuelve su ruta temporal.
fn synth_to_mp3(
    text: &str,
    voice_override: Option<&str>,
    rate_override: Option<&str>,
    pitch_override: Option<&str>,
    lang_override: Option<&str>,
) -> Result<std::path::PathBuf, String> {
    let spoken = speakable(text);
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
    let default_voice = if lang_override == Some("en") {
        "en-US-AriaNeural"
    } else {
        "es-ES-XimenaNeural"
    };
    let voice = pick(voice_override, &cfg.tts_voice, default_voice);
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


// --- Voz local Phonon (Noa) -------------------------------------------------
// Modelo español 40m en %APPDATA%\barra\phonon-40m-es (descargado por la
// persona desde Hugging Face: config.json, model.q8.gguf, tokenizer.json y
// default-voice.safetensors). La voz Noa se baja una vez del catalogo
// publico de voces. Sin API y sin internet tras esa primera descarga.
fn phonon_dir() -> std::path::PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("barra").join("phonon-40m-es")
}

fn phonon_voice_file() -> Result<std::path::PathBuf, String> {
    let path = phonon_dir().join("voices").join("Noa.safetensors");
    if path.is_file() {
        return Ok(path);
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let url = "https://huggingface.co/gradium/phonon-voices/resolve/main/voices/b6FvJAiokjdqIti4.safetensors";
    let status = Command::new("curl")
        .args(["-L", "-s", "-o"])
        .arg(&path)
        .arg(url)
        .status()
        .map_err(|e| format!("No se pudo descargar la voz Noa: {}", e))?;
    if !status.success() || !path.is_file() {
        return Err("No se pudo descargar la voz Noa".into());
    }
    Ok(path)
}


/// Estado del modelo local: la interfaz muestra descargar o listo.
#[tauri::command]
pub fn phonon_model_status() -> bool {
    phonon_dir().join("model.q8.gguf").is_file()
}

/// Descarga el modelo espanol desde Hugging Face con el token de la
/// persona (el modelo exige aceptar sus terminos; el token no se guarda).
#[tauri::command]
pub async fn download_phonon_model(token: String) -> Result<(), String> {
    let token = token.trim().to_string();
    if token.is_empty() {
        return Err("Pega tu token de Hugging Face".into());
    }
    let dir = phonon_dir();
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let client = reqwest::Client::new();
    for name in ["config.json", "model.q8.gguf", "tokenizer.json", "default-voice.safetensors"] {
        let url = format!(
            "https://huggingface.co/gradium/phonon-40m-es/resolve/main/{}",
            name
        );
        let response = client
            .get(&url)
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !response.status().is_success() {
            return Err(format!(
                "Hugging Face rechazo la descarga de {} ({}): acepta los terminos del modelo y revisa el token",
                name,
                response.status()
            ));
        }
        let bytes = response.bytes().await.map_err(|e| e.to_string())?;
        if bytes.len() < 100 {
            return Err(format!("Descarga vacia de {}", name));
        }
        std::fs::write(dir.join(name), &bytes).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Precarga el modelo en segundo plano al arrancar si Noa es la voz
/// elegida, para que la primera frase no pague la carga.
pub fn phonon_warmup() {
    let cfg = crate::load_ai_config();
    if !cfg.tts_voice.eq_ignore_ascii_case("phonon-noa") {
        return;
    }
    std::thread::spawn(|| {
        if let Err(e) = synth_local_noa("Hola.") {
            eprintln!("[phonon] precarga: {}", e);
        }
    });
}

fn synth_local_noa(text: &str) -> Result<Vec<u8>, String> {
    use ptts::checkpoint::{Checkpoint, ResolveOptions};
    use ptts::preprocess::Lang;
    use ptts::synth::{DeviceKind, Quant, SpeechOptions, SynthApi};
    use std::sync::{Mutex, OnceLock};
    static SYNTH: OnceLock<Mutex<Option<ptts::synth::Synth>>> = OnceLock::new();
    let cell = SYNTH.get_or_init(|| Mutex::new(None));
    let mut guard = cell.lock().map_err(|_| "voz local bloqueada".to_string())?;
    let t0 = std::time::Instant::now();
    if guard.is_none() {
        let dir = phonon_dir();
        if !dir.join("model.q8.gguf").is_file() {
            return Err(format!(
                "Falta el modelo Phonon en {}: descarga config.json, model.q8.gguf, tokenizer.json y default-voice.safetensors desde huggingface.co/gradium/phonon-40m-es",
                dir.display()
            ));
        }
        // Dos hilos bastan para hablar en tiempo real y no saturan la CPU
        // de quien tenga un PC modesto.
        xn::set_num_threads(2);
        // q8 en CPU con 2 hilos: la GPU Vulkan exige el SDK al compilar,
        // inviable para quien instala Barra; q8 ademas es mas ligero.
        let quant = Quant::Q80;
        let checkpoint = Checkpoint::locate(
            dir.to_string_lossy().as_ref(),
            ResolveOptions { quant, weights: None },
        )
        .map_err(|e| e.to_string())?;
        let mut synth = checkpoint
            .builder(Lang::Es)
            .device(DeviceKind::Cpu)
            .add_voice("Noa", phonon_voice_file()?)
            .build()
            .map_err(|e| e.to_string())?;
        checkpoint.register_voices(&mut synth);
        *guard = Some(synth);
        eprintln!("[phonon] modelo cargado en {:?}", t0.elapsed());
    }
    let synth = guard.as_ref().unwrap();
    let pcm = synth
        .say_with(&speakable(text), &SpeechOptions::default().voice("Noa"))
        .map_err(|e| e.to_string())?;
    eprintln!("[phonon] sintesis en {:?} ({} muestras)", t0.elapsed(), pcm.len());
    // WAV PCM16 mono a la frecuencia del modelo, listo para playInApp.
    let rate = synth.sample_rate();
    let mut wav = Vec::with_capacity(44 + pcm.len() * 2);
    let data_len = (pcm.len() * 2) as u32;
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data_len).to_le_bytes());
    wav.extend_from_slice(b"WAVEfmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes());
    wav.extend_from_slice(&rate.to_le_bytes());
    wav.extend_from_slice(&(rate * 2).to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes());
    wav.extend_from_slice(&16u16.to_le_bytes());
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_len.to_le_bytes());
    for s in pcm {
        wav.extend_from_slice(&((s.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes());
    }
    Ok(wav)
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
        let cfg = crate::load_ai_config();
        let chosen = voice.as_deref().unwrap_or(&cfg.tts_voice);
        if chosen.eq_ignore_ascii_case("phonon-noa") {
            let wav = synth_local_noa(&text).map_err(|e| {
                eprintln!("[phonon] error voz local: {}", e);
                let log = phonon_dir().join("phonon.log");
                let _ = std::fs::write(&log, &e);
                e
            })?;
            if wav.is_empty() {
                return Err("Audio vacío".into());
            }
            return Ok(STANDARD.encode(wav));
        }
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
pub async fn speak_sapi(text: String) -> Result<(), String> {
    let spoken = speakable(&text);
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
        assert_eq!(speakable("Son las 17:30."), "Son las diecisiete y treinta.");
        assert_eq!(speakable("A las 09:00"), "A las nueve y cero");
    }

    #[test]
    fn speakable_keeps_other_text() {
        assert_eq!(speakable("Hola mundo"), "Hola mundo");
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
