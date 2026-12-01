use base64::Engine;
use reqwest::multipart::{Form, Part};
use serde_json::Value;
use std::process::Command;

#[tauri::command]
pub async fn transcribe_audio(audio: String) -> Result<String, String> {
    let cfg = crate::load_ai_config();
    if cfg.api_key.trim().is_empty() || cfg.base_url.trim().is_empty() {
        return Err("Falta la clave o la URL base de la API".into());
    }

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(audio)
        .map_err(|e| e.to_string())?;

    let form = Form::new()
        .text("model", cfg.stt_model)
        .text("language", cfg.language)
        .text("response_format", "json")
        .part(
            "file",
            Part::bytes(bytes)
                .file_name("audio.webm")
                .mime_str("audio/webm")
                .map_err(|e| e.to_string())?,
        );

    let url = format!(
        "{}/audio/transcriptions",
        cfg.base_url.trim_end_matches('/')
    );
    let client = reqwest::Client::new();
    let response = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", cfg.api_key))
        .multipart(form)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let detail: String = text.chars().take(200).collect();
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

#[tauri::command]
pub fn speak(text: String) -> Result<(), String> {
    let spoken = speakable(&text);
    let dir = std::env::temp_dir();
    let txt = dir.join("barra_voice_text.txt");
    let mp3 = dir.join("barra_voice.mp3");
    std::fs::write(&txt, spoken.as_bytes()).map_err(|e| e.to_string())?;

    let generated = Command::new("python")
        .args([
            "-m",
            "edge_tts",
            "--voice",
            "es-ES-ElviraNeural",
            "--rate=+10%",
            "-f",
            txt.to_str().ok_or("ruta de texto no válida")?,
            "--write-media",
            mp3.to_str().ok_or("ruta de audio no válida")?,
            "--no-progress",
        ])
        .status()
        .map_err(|e| format!("No se pudo ejecutar edge-tts: {}", e))?;
    if !generated.success() || !mp3.exists() {
        return Err("No se pudo generar la voz".into());
    }

    let seconds = ((text.chars().count() / 12) + 3).max(3);
    let script = format!(
        "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MCI {{ [DllImport(\"winmm.dll\", CharSet=CharSet.Unicode)] public static extern int mciSendString(string cmd, System.Text.StringBuilder ret, int len, IntPtr hwnd); }}'; $null=[MCI]::mciSendString('open \"{}\" type mpegvideo alias lbvoice', $null,0,[IntPtr]::Zero); $null=[MCI]::mciSendString('play lbvoice', $null,0,[IntPtr]::Zero); Start-Sleep -Seconds {}; $null=[MCI]::mciSendString('close lbvoice', $null,0,[IntPtr]::Zero)",
        mp3.display(),
        seconds
    );
    Command::new("powershell")
        .args(["-NoProfile", "-Command", script.as_str()])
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
}
