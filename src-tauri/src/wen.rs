//! cerebro de Wen: herramientas, agente local con intenciones y bucle con API.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

// ── Utilidades de almacenamiento local ────────────────────────────────────────

pub mod wen_agent;

// Re-exportar tipos necesarios del agente
pub use wen_agent::execute_tool;

// Funciones de memoria semántica (implementadas directamente en wen_agent.rs o como commands Tauri)
// Estas están ahora disponibles como commands: embed_text, store_semantic_fact, search_semantic_memory, etc.

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolFunction {
    pub name: String,
    pub arguments: serde_json::Value,
}

pub fn data_dir() -> PathBuf {
    let base = std::env::var("APPDATA")
        .unwrap_or_else(|_| std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    let dir = PathBuf::from(base).join("barra").join("agent");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn load<T: serde::de::DeserializeOwned>(key: &str, default: T) -> T {
    std::fs::read_to_string(data_dir().join(format!("{}.json", key)))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(default)
}

pub fn save<T: Serialize>(key: &str, value: &T) {
    if let Ok(json) = serde_json::to_string_pretty(value) {
        let _ = std::fs::write(data_dir().join(format!("{}.json", key)), json);
    }
}

pub fn save_json<T: Serialize>(key: &str, value: &T) {
    save(key, value);
}

pub fn load_json_array(key: &str) -> Vec<serde_json::Value> {
    load(key, Vec::new())
}

// ── Coerción de argumentos ────────────────────────────────────────────────────
// Los modelos no siempre respetan el tipo del esquema: mandan "true" en vez de
// true o "0" en vez de 0. Sin esto, las herramientas fallan en silencio.

pub fn arg_bool(args: &serde_json::Value, key: &str, default: bool) -> bool {
    match args.get(key) {
        Some(serde_json::Value::Bool(b)) => *b,
        Some(serde_json::Value::String(s)) => matches!(
            s.trim().to_lowercase().as_str(),
            "true" | "1" | "yes" | "si" | "sí"
        ),
        Some(serde_json::Value::Number(n)) => n.as_i64().map(|i| i != 0).unwrap_or(default),
        _ => default,
    }
}

pub fn arg_u64(args: &serde_json::Value, key: &str) -> Option<u64> {
    match args.get(key) {
        Some(serde_json::Value::Number(n)) => n.as_u64(),
        Some(serde_json::Value::String(s)) => s.trim().parse::<u64>().ok(),
        _ => None,
    }
}

pub fn arg_str(args: &serde_json::Value, key: &str) -> String {
    match args.get(key) {
        Some(serde_json::Value::String(s)) => s.trim().to_string(),
        Some(serde_json::Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

/// Acepta `YYYY-MM-DDTHH:MM:SS`, `YYYY-MM-DDTHH:MM`, fecha suelta o RFC3339
/// y devuelve siempre RFC3339 con la zona local. Así el agente y la interfaz
/// leen las mismas fechas.
pub fn normalize_datetime(raw: &str) -> Option<String> {
    use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, TimeZone};

    let raw = raw.trim();
    if raw.is_empty() {
        return None;
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(raw) {
        return Some(dt.with_timezone(&Local).to_rfc3339());
    }
    if let Ok(dt) = NaiveDateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S") {
        return Local.from_local_datetime(&dt).single().map(|d| d.to_rfc3339());
    }
    if let Ok(dt) = NaiveDateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M") {
        return Local.from_local_datetime(&dt).single().map(|d| d.to_rfc3339());
    }
    if let Ok(date) = NaiveDate::parse_from_str(raw, "%Y-%m-%d") {
        let dt = date.and_hms_opt(9, 0, 0)?;
        return Local.from_local_datetime(&dt).single().map(|d| d.to_rfc3339());
    }
    None
}

pub fn parse_datetime(raw: &str) -> Option<chrono::DateTime<chrono::Local>> {
    use chrono::{DateTime, Local};

    let normalized = normalize_datetime(raw)?;
    DateTime::parse_from_rfc3339(&normalized)
        .ok()
        .map(|dt| dt.with_timezone(&Local))
}

// ── Configuración y almacenamiento local del agente ───────────────────────────

#[derive(Debug, Clone, Serialize)]
pub struct WenAction {
    pub name: String,
    pub args: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct WenState {
    pub name: String,
    pub facts: Vec<String>,
}

impl Default for WenState {
    fn default() -> Self {
        Self {
            name: String::new(),
            facts: Vec::new(),
        }
    }
}

fn state_path() -> PathBuf {
    let base = std::env::var("APPDATA")
        .unwrap_or_else(|_| std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    PathBuf::from(base).join("barra").join("wen.json")
}

pub fn load_state() -> WenState {
    std::fs::read_to_string(state_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_state(state: &WenState) {
    if let Some(parent) = state_path().parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(state) {
        let _ = std::fs::write(state_path(), json);
    }
}

/// Nombre con el que Wen llama a la persona. Lo fija cada usuario en
/// Ajustes; sin nombre guardado, Wen habla de tu y nunca inventa uno.
#[tauri::command]
pub fn get_wen_name() -> String {
    load_state().name
}

#[tauri::command]
pub fn set_wen_name(name: String) {
    let mut state = load_state();
    state.name = name.trim().chars().take(40).collect();
    save_state(&state);
}
