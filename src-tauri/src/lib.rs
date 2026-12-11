mod apps;
mod autostart;
mod calendar;
mod embeddings;
mod media;
mod monitors;
mod notes;
mod quiet;
mod system_stats;
mod tasks;
mod voice;
mod whisper_local;
mod wen;

use serde::{Deserialize, Serialize};
use tauri::Emitter;
use std::path::PathBuf;
use std::process::Command;
use windows::Win32::Foundation::{POINT, RECT};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetCursorPos, GetForegroundWindow, GetSystemMetrics, GetWindowLongPtrW,
    GetWindowRect, GWL_STYLE, SM_CXSCREEN, SM_CYSCREEN,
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
            stt_model: String::new(),
            stt_base_url: String::new(),
            stt_api_key: String::new(),
            language: String::new(),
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
async fn ask_ai(
    prompt: String,
    context: String,
    mode: String,
    lang: Option<String>,
    api_key: Option<String>,
    base_url: Option<String>,
    model: Option<String>,
) -> Result<String, String> {
    let cfg = load_ai_config();
    let pick = |ov: Option<String>, stored: &str| -> String {
        ov.map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| stored.trim().to_string())
    };
    let effective_base = pick(base_url, &cfg.base_url);
    let effective_key = pick(api_key, &cfg.api_key);
    let effective_model = pick(model, &cfg.model);
    if effective_base.is_empty() {
        return Err("Falta la URL base de la API".into());
    }
    if effective_model.is_empty() {
        return Err("Falta elegir un modelo de chat".into());
    }

    let url = format!("{}/chat/completions", effective_base.trim_end_matches('/'));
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

    let mut body = serde_json::json!({
        "model": effective_model,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.6,
        "max_tokens": 300
    });

    let mut value = send_chat(&client, &url, &effective_key, &body).await?;
    let mut content = value["choices"][0]["message"]["content"].as_str().unwrap_or("").to_string();
    // Modelos de razonamiento: si gastaron los tokens pensando, reintenta con más margen.
    // OpenRouter usa "reasoning"; los compatibles con OpenAI, "reasoning_content".
    let has_reasoning = {
        let message = &value["choices"][0]["message"];
        message["reasoning_content"].is_string() || message["reasoning"].is_string()
    };
    if content.trim().is_empty() && has_reasoning {
        body["max_tokens"] = serde_json::json!(1500);
        value = send_chat(&client, &url, &effective_key, &body).await?;
        content = value["choices"][0]["message"]["content"].as_str().unwrap_or("").to_string();
    }
    if content.trim().is_empty() {
        return Err("Respuesta inesperada del modelo".into());
    }
    Ok(content)
}

async fn send_chat(
    client: &reqwest::Client,
    url: &str,
    api_key: &str,
    body: &serde_json::Value,
) -> Result<serde_json::Value, String> {
    let mut request = client
        .post(url)
        .header("Content-Type", "application/json");
    // Los servidores locales (LM Studio, Ollama…) no piden clave.
    if !api_key.trim().is_empty() {
        request = request.header("Authorization", format!("Bearer {}", api_key.trim()));
    }
    let response = request
        .json(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let detail: String = text.chars().take(200).collect();
        return Err(format!("API devolvió {}: {}", status, detail));
    }
    serde_json::from_str(&text).map_err(|e| e.to_string())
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
async fn wen_input(app: tauri::AppHandle, text: String, lang: String, city: String) -> wen::wen_agent::WenResult {
    let result = wen::wen_agent::run(&text, &lang, &city).await;
    eprintln!("[wen_input] texto='{}' lang='{}' -> source={} texto_resp='{}'", text, lang, result.source, result.text);
    let _ = app.emit("wen-tools", &result);
    result
}

#[tauri::command]
fn wen_state() -> serde_json::Value {
    serde_json::json!({
        "tasks": wen::load_json_array("tasks"),
        "events": wen::load_json_array("local_events"),
        "notes": wen::load("notes", String::new()),
        "memory": wen::load_state()
    })
}

// ─── Datos compartidos entre la interfaz y Wen ────────────────────────────────
// Una sola fuente de verdad: %APPDATA%\barra\agent. La interfaz hidrata desde
// aquí y guarda aquí; el agente lee y escribe los mismos archivos.

#[tauri::command]
fn load_agent_data() -> serde_json::Value {
    let dir = wen::data_dir();
    let tasks_ready = dir.join("tasks.json").exists();
    let events_ready = dir.join("local_events.json").exists();
    let notes_ready = dir.join("notes.json").exists();
    serde_json::json!({
        "initialized": tasks_ready || events_ready || notes_ready,
        "tasks_initialized": tasks_ready,
        "events_initialized": events_ready,
        "notes_initialized": notes_ready,
        "tasks": wen::load_json_array("tasks"),
        "events": wen::load_json_array("local_events"),
        "notes": wen::load("notes", String::new())
    })
}

fn value_title(v: &serde_json::Value) -> String {
    v.get("title")
        .or_else(|| v.get("t"))
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .trim()
        .to_lowercase()
}

fn merge_agent_values(
    tasks: Vec<serde_json::Value>,
    events: Vec<serde_json::Value>,
    notes: String,
    backend_tasks: Vec<serde_json::Value>,
    backend_events: Vec<serde_json::Value>,
    backend_notes: String,
) -> (Vec<serde_json::Value>, Vec<serde_json::Value>, String) {
    let mut merged_tasks = tasks;
    for task in backend_tasks {
        let key = value_title(&task);
        if key.is_empty() || !merged_tasks.iter().any(|t| value_title(t) == key) {
            merged_tasks.push(task);
        }
    }

    let mut merged_events = events;
    for event in backend_events {
        let key = value_title(&event);
        let same = merged_events.iter().any(|e| {
            value_title(e) == key
                && e.get("start").and_then(|s| s.as_str())
                    == event.get("start").and_then(|s| s.as_str())
        });
        if key.is_empty() || !same {
            merged_events.push(event);
        }
    }

    let merged_notes = if notes.trim().is_empty() { backend_notes } else { notes };
    (merged_tasks, merged_events, merged_notes)
}

/// Primera ejecución de la fuente única: mezcla lo que había en localStorage
/// con lo que ya tuviera el agente, sin borrar nada de ninguno de los dos.
#[tauri::command]
fn migrate_agent_data(
    tasks: Vec<serde_json::Value>,
    events: Vec<serde_json::Value>,
    notes: String,
) -> serde_json::Value {
    let marker = wen::data_dir().join("migrated_v3");
    if marker.exists() {
        return load_agent_data();
    }

    let (merged_tasks, merged_events, merged_notes) = merge_agent_values(
        tasks,
        events,
        notes,
        wen::load_json_array("tasks"),
        wen::load_json_array("local_events"),
        wen::load("notes", String::new()),
    );

    wen::save_json("tasks", &merged_tasks);
    wen::save_json("local_events", &merged_events);
    wen::save("notes", &merged_notes);
    let _ = std::fs::write(&marker, "3");

    serde_json::json!({
        "initialized": true,
        "tasks": merged_tasks,
        "events": merged_events,
        "notes": merged_notes
    })
}

#[tauri::command]
fn save_tasks(tasks: Vec<serde_json::Value>) {
    wen::save_json("tasks", &tasks);
}

#[tauri::command]
fn save_events(events: Vec<serde_json::Value>) {
    wen::save_json("local_events", &events);
}

#[tauri::command]
fn save_notes(notes: String) {
    wen::save("notes", &notes);
}

#[tauri::command]
fn clear_wen_history() {
    wen::wen_agent::clear_chat_history();
}

#[tauri::command]
async fn get_ai_limits() -> Result<AiLimits, String> {
    let cfg = load_ai_config();
    if cfg.base_url.trim().is_empty() {
        return Err("Falta la URL base de la API".into());
    }
    let url = format!("{}/models", cfg.base_url.trim_end_matches('/'));
    let mut request = reqwest::Client::new().get(&url);
    if !cfg.api_key.trim().is_empty() {
        request = request.header("Authorization", format!("Bearer {}", cfg.api_key.trim()));
    }
    let response = request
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
async fn list_ai_models(api_key: String, base_url: String) -> Result<Vec<String>, String> {
    if base_url.trim().is_empty() {
        return Err("Falta la URL base".into());
    }
    let url = format!("{}/models", base_url.trim().trim_end_matches('/'));
    let mut request = reqwest::Client::new().get(&url);
    if !api_key.trim().is_empty() {
        request = request.header("Authorization", format!("Bearer {}", api_key.trim()));
    }
    let response = request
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

/// Cierra otra instancia de Barra abierta: comparte el perfil de WebView2 y
/// bloquea el arranque. Devuelve false si no se pudo cerrar (avisa al usuario).
#[cfg(windows)]
fn ensure_single_instance() -> bool {
    use windows::core::{BOOL, PCWSTR};
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, TRUE, WPARAM};
    use windows::Win32::System::Threading::{
        OpenProcess, TerminateProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowThreadProcessId, IsWindow, MessageBoxW, PostMessageW,
        MB_ICONINFORMATION, MB_OK, WM_CLOSE,
    };

    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let found = &mut *(lparam.0 as *mut Vec<(HWND, u32)>);
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid != 0 && pid != std::process::id() && is_barra_process(pid) {
            found.push((hwnd, pid));
        }
        TRUE
    }

    let mut found: Vec<(HWND, u32)> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut found as *mut Vec<(HWND, u32)> as isize));
        if found.is_empty() {
            return true;
        }
        for (hwnd, _) in &found {
            let _ = PostMessageW(Some(*hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
        // Espera a que la ventana se cierre antes de forzar el proceso.
        for _ in 0..30 {
            std::thread::sleep(std::time::Duration::from_millis(100));
            if !found.iter().any(|(hwnd, _)| IsWindow(Some(*hwnd)).as_bool()) {
                break;
            }
        }
        let mut pids: Vec<u32> = Vec::new();
        for (_, pid) in &found {
            if !pids.contains(pid) {
                pids.push(*pid);
            }
        }
        let mut closed = true;
        for pid in pids {
            if let Ok(handle) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                let _ = TerminateProcess(handle, 0);
                let _ = CloseHandle(handle);
            }
            // Comprueba que el proceso ya no existe (o no se pudo cerrar).
            let mut gone = false;
            for _ in 0..20 {
                match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                    Ok(handle) => {
                        let _ = CloseHandle(handle);
                        std::thread::sleep(std::time::Duration::from_millis(100));
                    }
                    Err(_) => { gone = true; break; }
                }
            }
            if !gone {
                closed = false;
            }
        }
        if closed {
            return true;
        }
        let text: Vec<u16> = "Cierra la otra ventana de Barra para abrir esta.\nClose the other Barra window to open this one.\0"
            .encode_utf16()
            .collect();
        let caption: Vec<u16> = "Barra\0".encode_utf16().collect();
        MessageBoxW(None, PCWSTR(text.as_ptr()), PCWSTR(caption.as_ptr()), MB_OK | MB_ICONINFORMATION);
    }
    false
}

#[cfg(windows)]
fn is_barra_process(pid: u32) -> bool {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return false;
        };
        let mut buffer = [0u16; 260];
        let mut len = buffer.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_FORMAT(0),
            PWSTR(buffer.as_mut_ptr()),
            &mut len,
        );
        let _ = CloseHandle(handle);
        ok.is_ok()
            && String::from_utf16_lossy(&buffer[..len as usize])
                .to_lowercase()
                .ends_with("barra-app.exe")
    }
}

// ─── Fin de utilidades de ventana ─────────────────────────────────────────────

pub fn run() {
    #[cfg(windows)]
    if !ensure_single_instance() {
        return;
    }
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

            // Inicializar directorio de embeddings (Fase 3)
            crate::embeddings::init_embeddings_dir();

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
            wen_input,
            get_ai_limits,
            list_ai_models,
            voice::transcribe_audio,
            voice::speak,
            voice::speak_external,
            voice::speak_sapi,
            whisper_local::list_whisper_models,
            whisper_local::download_whisper_model,
            whisper_local::transcribe_local,
            whisper_local::delete_whisper_model,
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
            get_installed_modules,
            is_fullscreen_active,
            autostart::is_autostart_enabled,
            autostart::set_autostart,
            monitors::list_monitors,
            monitors::get_monitor_rect,
            monitors::is_fullscreen_on_monitor,
            tasks::create_task,
            tasks::list_tasks,
            tasks::complete_task,
            tasks::update_task,
            tasks::delete_task,
            notes::write_note,
            notes::read_notes,
            notes::clear_notes,
            wen_state,  // Command que carga estado del asistente
            load_agent_data,
            migrate_agent_data,
            save_tasks,
            save_events,
            save_notes,
            clear_wen_history,
            // Embeddings y memoria semántica (Fase 3)
            embeddings::embed_text,
            embeddings::store_semantic_fact,
            embeddings::search_semantic_memory,
            embeddings::forget_semantic_fact,
            embeddings::list_semantic_facts,
            embeddings::clear_semantic_memory,
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar la barra");
}

#[cfg(test)]
mod merge_tests {
    use super::*;

    #[test]
    fn merge_keeps_both_sides_without_duplicates() {
        let local_tasks = vec![
            serde_json::json!({ "t": "comprar pan", "done": false }),
            serde_json::json!({ "t": "Llamar", "done": true }),
        ];
        let backend_tasks = vec![
            serde_json::json!({ "t": "llamar", "done": true }),
            serde_json::json!({ "t": "vieja", "done": true }),
        ];
        let (tasks, _, notes) = merge_agent_values(
            local_tasks,
            vec![],
            String::new(),
            backend_tasks,
            vec![],
            "nota antigua".into(),
        );
        assert_eq!(tasks.len(), 3);
        assert_eq!(tasks[2]["t"], "vieja");
        assert_eq!(notes, "nota antigua");
    }

    #[test]
    fn local_notes_win_when_present() {
        let (_, _, notes) = merge_agent_values(
            vec![], vec![], "nota nueva".into(),
            vec![], vec![], "nota antigua".into(),
        );
        assert_eq!(notes, "nota nueva");
    }

    #[test]
    fn events_merge_only_when_title_and_start_match() {
        let local = vec![serde_json::json!({ "title": "Dentista", "start": "2026-12-12T10:00:00+01:00" })];
        let backend = vec![
            serde_json::json!({ "title": "dentista", "start": "2026-12-12T10:00:00+01:00" }),
            serde_json::json!({ "title": "Dentista", "start": "2026-12-13T10:00:00+01:00" }),
        ];
        let (_, events, _) = merge_agent_values(vec![], local, String::new(), vec![], backend, String::new());
        assert_eq!(events.len(), 2);
    }
}
