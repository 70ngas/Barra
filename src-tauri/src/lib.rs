mod apps;
mod autostart;
mod calendar;
mod media;
mod monitors;
mod quiet;
mod system_stats;
mod voice;

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
#[cfg(windows)]
use windows::core::PWSTR;
use windows::Win32::Foundation::{CloseHandle, POINT, RECT};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetCursorPos, GetForegroundWindow, GetSystemMetrics, GetWindowLongPtrW,
    GetWindowRect, GetWindowThreadProcessId, GWL_STYLE, SM_CXSCREEN, SM_CYSCREEN,
};
#[cfg(windows)]
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT, PROCESS_QUERY_LIMITED_INFORMATION,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AiConfig {
    pub api_key: String,
    pub base_url: String,
    pub model: String,
    pub stt_model: String,
    pub stt_base_url: String,
    pub stt_api_key: String,
    pub language: String,
    pub tts_voice: String,
    pub tts_rate: String,
    pub tts_pitch: String,
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            api_key: String::new(),
            base_url: String::new(),
            model: String::new(),
            stt_model: "whisper-large-v3-turbo".into(),
            stt_base_url: String::new(),
            stt_api_key: String::new(),
            language: "es".into(),
            tts_voice: "es-ES-XimenaNeural".into(),
            tts_rate: "-8%".into(),
            tts_pitch: "+0Hz".into(),
        }
    }
}

fn config_path() -> PathBuf {
    let base = std::env::var("APPDATA")
        .unwrap_or_else(|_| std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    PathBuf::from(base).join("barra").join("ai.json")
}

fn write_ai_config(config: &AiConfig) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_ai_config() -> AiConfig {
    let mut cfg = std::fs::read_to_string(config_path())
        .ok()
        .and_then(|s| serde_json::from_str::<AiConfig>(&s).ok())
        .unwrap_or_default();
    let defaults = AiConfig::default();
    if cfg.tts_voice.trim().is_empty() { cfg.tts_voice = defaults.tts_voice; }
    if cfg.tts_rate.trim().is_empty() { cfg.tts_rate = defaults.tts_rate; }
    if cfg.tts_pitch.trim().is_empty() { cfg.tts_pitch = defaults.tts_pitch; }
    let _ = write_ai_config(&cfg);
    cfg
}

#[tauri::command]
fn save_ai_config(config: AiConfig) -> Result<(), String> {
    write_ai_config(&config)
}

#[tauri::command]
async fn ask_ai(prompt: String, context: String, mode: String, lang: Option<String>) -> Result<String, String> {
    let cfg = load_ai_config();
    if cfg.api_key.trim().is_empty() {
        return Err("Falta la clave de la API".into());
    }

    let url = format!("{}/chat/completions", cfg.base_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let system = match mode.as_str() {
        "event" => format!(
            "Eres un asistente que agenda eventos. Responde SOLO con un objeto JSON válido con la forma {{\"title\":\"...\",\"start\":\"YYYY-MM-DDTHH:MM:SS\"}}, sin texto adicional. Usa la hora local indicada como referencia y elige una fecha futura. Datos locales:\n{}",
            context
        ),
        "task" => format!(
            "Extrae una tarea de lo que te piden. Responde SOLO con un objeto JSON válido con la forma {{\"title\":\"...\",\"due\":\"YYYY-MM-DDTHH:MM:SS\"}}, sin texto adicional. Usa la hora local indicada como referencia. Si no se menciona una hora explícita, due debe ser null. No inventes horas. Datos locales:\n{}",
            context
        ),
        "app" => format!(
            "Extrae el nombre de la aplicación que quieren abrir. Responde SOLO con un objeto JSON válido con la forma {{\"name\":\"...\"}}, sin texto adicional. Usa el nombre corto de la app, sin palabras como 'abrir' o 'aplicación'. Apps disponibles: {}",
            context
        ),
        _ => {
            if lang.as_deref() == Some("en") {
                format!(
                    "Your name is Wen and you are Barra's assistant. Be brief and useful. Always answer in English, in at most 4 sentences. If asked your name, say Wen; if asked about the model, say it may change depending on the configuration, without making up figures. Write times without zero minutes: say 'at 10', never 'at 10:00'. You can add tasks and notes and schedule events in Barra's local calendar: the app saves them for you. The iCal calendar is read-only; do not say you lack write access to tasks or notes. Never claim you have already scheduled an event: if the user only gives you details, ask them to say 'schedule' so the app saves it. Local user data:\n{}",
                    context
                )
            } else {
                format!(
                    "Te llamas Wen y eres la asistente de Barra. Eres breve y útil. Responde siempre en español, en máximo 4 frases. Si te preguntan cómo te llamas, di Wen; si preguntan por el modelo, di que puede cambiar según la configuración, sin inventar cifras. Escribe las horas sin minutos cuando sean en punto: di «a las 10», nunca «a las 10:00» ni «y 0». Puedes añadir tareas y notas y agendar eventos en el calendario local de Barra: la app los guarda por ti. El calendario iCal es de solo lectura; no digas que no tienes acceso de escritura a tareas o notas. Nunca afirmes que ya agendaste un evento: si el usuario solo te da datos, pídele que diga «agendar» para que la app lo guarde. Datos locales del usuario:\n{}",
                    context
                )
            }
        }
    };

    let body = serde_json::json!({
        "model": cfg.model,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.6,
        "max_tokens": 300
    });

    let response = client
        .post(&url)
        .header("Authorization", format!("Bearer {}", cfg.api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let detail: String = text.chars().take(200).collect();
        return Err(format!("API devolvió {}: {}", status, detail));
    }

    let value: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    value["choices"][0]["message"]["content"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "Respuesta inesperada del modelo".into())
}

#[derive(Debug, Clone, Serialize)]
pub struct AiLimits {
    pub requests_remaining: Option<i64>,
    pub requests_limit: Option<i64>,
    pub tokens_remaining: Option<i64>,
    pub tokens_limit: Option<i64>,
    pub reset_requests: Option<String>,
    pub reset_tokens: Option<String>,
}

#[tauri::command]
async fn get_ai_limits() -> Result<AiLimits, String> {
    let cfg = load_ai_config();
    if cfg.api_key.trim().is_empty() {
        return Err("Falta la clave de la API".into());
    }
    let url = format!("{}/models", cfg.base_url.trim_end_matches('/'));
    let response = reqwest::Client::new()
        .get(&url)
        .header("Authorization", format!("Bearer {}", cfg.api_key))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("API devolvió {}", response.status()));
    }
    let header_i64 = |name: &str| -> Option<i64> {
        response
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<i64>().ok())
    };
    let header_str = |name: &str| -> Option<String> {
        response
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(|v| v.to_string())
    };
    Ok(AiLimits {
        requests_remaining: header_i64("x-ratelimit-remaining-requests"),
        requests_limit: header_i64("x-ratelimit-limit-requests"),
        tokens_remaining: header_i64("x-ratelimit-remaining-tokens"),
        tokens_limit: header_i64("x-ratelimit-limit-tokens"),
        reset_requests: header_str("x-ratelimit-reset-requests"),
        reset_tokens: header_str("x-ratelimit-reset-tokens"),
    })
}

#[tauri::command]
async fn list_ai_models() -> Result<Vec<String>, String> {
    let cfg = load_ai_config();
    if cfg.api_key.trim().is_empty() || cfg.base_url.trim().is_empty() {
        return Err("Guarda primero la clave y la URL base".into());
    }
    let url = format!("{}/models", cfg.base_url.trim_end_matches('/'));
    let response = reqwest::Client::new()
        .get(&url)
        .header("Authorization", format!("Bearer {}", cfg.api_key))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("API devolvió {}", response.status()));
    }
    let body: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
    let models = body["data"]
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|m| m["id"].as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    Ok(models)
}

#[tauri::command]
fn is_fullscreen_active() -> Result<bool, String> {
    #[cfg(windows)]
    {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return Ok(false);
            }
            let mut class = [0u16; 256];
            let class_len = GetClassNameW(hwnd, &mut class) as usize;
            let class_name = String::from_utf16_lossy(&class[..class_len]);
            if matches!(
                class_name.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return Ok(false);
            }
            let mut rect = RECT::default();
            GetWindowRect(hwnd, &mut rect).map_err(|e| e.to_string())?;
            let screen_w = GetSystemMetrics(SM_CXSCREEN);
            let screen_h = GetSystemMetrics(SM_CYSCREEN);
            let covers_screen = rect.left <= 2
                && rect.top <= 2
                && rect.right >= screen_w - 2
                && rect.bottom >= screen_h - 2;
            if !covers_screen {
                return Ok(false);
            }
            // Diferenciar pantalla completa real de una ventana maximizada:
            // las apps a pantalla completa suelen usar WS_POPUP o no tener WS_CAPTION.
            let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
            let popup = (style & 0x80000000) != 0;
            let no_caption = (style & 0x00C00000) == 0;
            Ok(popup || no_caption)
        }
    }

    #[cfg(not(windows))]
    {
        Ok(false)
    }
}

#[tauri::command]
fn get_installed_modules() -> Vec<String> {
    let Some(path) = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("selected_modules.txt")))
    else {
        return Vec::new();
    };
    std::fs::read_to_string(path)
        .unwrap_or_default()
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

#[tauri::command]
fn get_cursor_position() -> Result<(i32, i32), String> {
    #[cfg(windows)]
    {
        let mut point = POINT::default();
        unsafe {
            GetCursorPos(&mut point).map_err(|e| e.to_string())?;
        }
        Ok((point.x, point.y))
    }

    #[cfg(not(windows))]
    {
        Err("Solo disponible en Windows".to_string())
    }
}

#[tauri::command]
fn get_foreground_app() -> Result<String, String> {
    #[cfg(windows)]
    {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return Ok(String::new());
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == 0 {
                return Ok(String::new());
            }
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
                .map_err(|e| e.to_string())?;
            if handle.is_invalid() {
                return Ok(String::new());
            }
            let mut buffer = [0u16; 260];
            let mut length = buffer.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_FORMAT(0),
                PWSTR(buffer.as_mut_ptr()),
                &mut length,
            );
            let _ = CloseHandle(handle);
            if ok.is_err() {
                return Ok(String::new());
            }
            let path = String::from_utf16_lossy(&buffer[..length as usize]);
            let name = path.rsplit(['\\', '/']).next().unwrap_or("").trim().to_string();
            Ok(name)
        }
    }

    #[cfg(not(windows))]
    {
        Ok(String::new())
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_shortcuts(["alt+space", "alt+b", "alt+p", "alt+m"])
                .expect("atajos globales")
                .with_handler(|app, shortcut, event| {
                    use tauri::{Emitter, Manager};
                    use tauri_plugin_global_shortcut::ShortcutState;
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let key = shortcut.to_string().to_lowercase();
                    let action = if key.contains("space") {
                        "asistente"
                    } else if key.contains('b') {
                        "buscador"
                    } else if key.contains('m') {
                        "voz"
                    } else {
                        "pomodoro"
                    };
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.set_focus();
                        let _ = app.emit("global-shortcut", action);
                    }
                })
                .build(),
        )
        .setup(|app| {
            use tauri::menu::{MenuBuilder, MenuItem, PredefinedMenuItem};
            use tauri::tray::{TrayIconBuilder, TrayIconEvent};
            use tauri::{Emitter, Manager};

            crate::voice::clean_voice_files();

            let toggle = MenuItem::new(
                app.handle(),
                "Mostrar / ocultar Barra",
                true,
                Some("toggle"),
            )?;
            let settings = MenuItem::new(app.handle(), "Ajustes", true, Some("settings"))?;
            let quit = PredefinedMenuItem::quit(app.handle(), Some("Salir"))?;
            let menu = MenuBuilder::new(app.handle())
                .item(&toggle)
                .item(&settings)
                .item(&PredefinedMenuItem::separator(app.handle())?)
                .item(&quit)
                .build()?;

            let icon = app.default_window_icon().cloned().unwrap_or_else(|| {
                tauri::image::Image::from_path(concat!(
                    env!("CARGO_MANIFEST_DIR"),
                    "/icons/32x32.png"
                ))
                .expect("icono de bandeja")
            });

            TrayIconBuilder::with_id("barra-tray")
                .icon(icon)
                .tooltip("Barra")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::DoubleClick { .. } = event {
                        if let Some(window) = tray.app_handle().get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "toggle" => {
                        if let Some(window) = app.get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    }
                    "settings" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                            let _ = window.emit("tray-settings", ());
                        }
                    }
                    _ => {}
                })
                .build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_ai_config,
            save_ai_config,
            ask_ai,
            get_ai_limits,
            list_ai_models,
            voice::transcribe_audio,
            voice::speak,
            voice::speak_external,
            calendar::load_calendar_config,
            calendar::save_calendar_credentials,
            calendar::save_calendar_ics_url,
            calendar::connect_google_calendar,
            calendar::get_next_event,
            calendar::create_calendar_event,
            system_stats::get_system_stats,
            apps::list_apps,
            apps::open_app,
            media::get_media_info,
            media::media_control,
            get_cursor_position,
            get_foreground_app,
            get_installed_modules,
            is_fullscreen_active,
            autostart::is_autostart_enabled,
            autostart::set_autostart,
            monitors::list_monitors,
            monitors::get_monitor_rect,
            monitors::is_fullscreen_on_monitor
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar la barra");
}
