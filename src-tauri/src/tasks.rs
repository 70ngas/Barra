//! Commands Tauri para gestión de tareas

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub t: String,
    pub done: bool,
    pub due: Option<String>,
}

#[tauri::command]
pub fn create_task(title: String, due: Option<String>) -> Result<String, String> {
    if title.trim().is_empty() {
        return Err("El título de la tarea no puede estar vacío".into());
    }

    let tasks: Vec<Task> = std::fs::read_to_string(
        super::wen::data_dir().join("tasks.json")
    )
    .ok()
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default();

    let mut new_tasks = tasks;
    new_tasks.push(Task {
        t: title,
        done: false,
        due,
    });

    let json = serde_json::to_string_pretty(&new_tasks).map_err(|e| e.to_string())?;
    std::fs::write(
        super::wen::data_dir().join("tasks.json"),
        json,
    ).map_err(|e| e.to_string())?;

    Ok("Tarea creada".into())
}

#[tauri::command]
pub fn list_tasks(all: bool) -> Result<Vec<Task>, String> {
    let tasks: Vec<Task> = std::fs::read_to_string(
        super::wen::data_dir().join("tasks.json")
    )
    .ok()
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default();

    if all {
        Ok(tasks)
    } else {
        Ok(tasks.into_iter().filter(|t| !t.done).collect())
    }
}

#[tauri::command]
pub fn complete_task(index: Option<usize>, title: Option<String>) -> Result<String, String> {
    let mut tasks: Vec<Task> = std::fs::read_to_string(
        super::wen::data_dir().join("tasks.json")
    )
    .ok()
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default();

    let mut found = false;
    for (i, task) in tasks.iter_mut().enumerate() {
        let matches_index = index.map(|idx| idx == i).unwrap_or(false);
        let matches_title = title.as_ref()
            .map(|t| task.t.to_lowercase().contains(&t.to_lowercase()))
            .unwrap_or(false);

        if matches_index || matches_title {
            task.done = true;
            found = true;
            break;
        }
    }

    if !found {
        return Err("Tarea no encontrada".into());
    }

    let json = serde_json::to_string_pretty(&tasks).map_err(|e| e.to_string())?;
    std::fs::write(
        super::wen::data_dir().join("tasks.json"),
        json,
    ).map_err(|e| e.to_string())?;

    Ok("Tarea marcada como hecha".into())
}

#[tauri::command]
pub fn update_task(
    index: Option<usize>,
    title: Option<String>,
    new_title: Option<String>,
    due: Option<String>,
) -> Result<String, String> {
    let mut tasks: Vec<Task> = std::fs::read_to_string(
        super::wen::data_dir().join("tasks.json")
    )
    .ok()
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default();

    let mut found = false;
    for task in tasks.iter_mut() {
        let matches_index = index.map(|idx| {
            // No tenemos el índice directamente en el iterador, así que buscamos por posición
            true // Esto se manejará diferente
        }).unwrap_or(false);

        // Simplificado: buscamos por título parcial
        if let Some(ref t) = title {
            if task.t.to_lowercase().contains(&t.to_lowercase()) {
                if let Some(nt) = new_title {
                    task.t = nt;
                }
                task.due = due;
                found = true;
                break;
            }
        }
    }

    if !found {
        return Err("Tarea no encontrada".into());
    }

    let json = serde_json::to_string_pretty(&tasks).map_err(|e| e.to_string())?;
    std::fs::write(
        super::wen::data_dir().join("tasks.json"),
        json,
    ).map_err(|e| e.to_string())?;

    Ok("Tarea actualizada".into())
}

#[tauri::command]
pub fn delete_task(index: usize) -> Result<String, String> {
    let mut tasks: Vec<Task> = std::fs::read_to_string(
        super::wen::data_dir().join("tasks.json")
    )
    .ok()
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default();

    if index >= tasks.len() {
        return Err("Índice inválido".into());
    }

    tasks.remove(index);

    let json = serde_json::to_string_pretty(&tasks).map_err(|e| e.to_string())?;
    std::fs::write(
        super::wen::data_dir().join("tasks.json"),
        json,
    ).map_err(|e| e.to_string())?;

    Ok("Tarea eliminada".into())
}