//! Commands Tauri para gestión de notas

use serde::Serialize;

#[tauri::command]
pub fn write_note(text: String) -> Result<String, String> {
    if text.trim().is_empty() {
        return Err("El texto de la nota no puede estar vacío".into());
    }

    let current: String = std::fs::read_to_string(
        super::wen::data_dir().join("notes.json")
    )
    .ok()
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or(String::new());

    let next = if current.trim().is_empty() {
        text
    } else {
        format!("{}\n{}", current, text)
    };

    std::fs::write(
        super::wen::data_dir().join("notes.json"),
        next,
    ).map_err(|e| e.to_string())?;

    Ok("Nota guardada".into())
}

#[tauri::command]
pub fn read_notes() -> Result<String, String> {
    let notes: String = std::fs::read_to_string(
        super::wen::data_dir().join("notes.json")
    )
    .ok()
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default();

    if notes.trim().is_empty() {
        Ok("No hay notas".into())
    } else {
        Ok(notes)
    }
}

#[tauri::command]
pub fn clear_notes() -> Result<String, String> {
    std::fs::write(
        super::wen::data_dir().join("notes.json"),
        "[]",
    ).map_err(|e| e.to_string())?;

    Ok("Notas borradas".into())
}