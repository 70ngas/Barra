//! Cerebro de Wen: agente conversacional con tool calling nativo y memoria
//!
//! Características:
//! - Conversación con historial completo (no se olvida de nada)
//! - Tool calling robusto con esquemas estrictos OpenAI-compatible
//! - Loop de herramientas ilimitado hasta respuesta final
//! - Memoria persistente con nombre de usuario e inteligencia factual

use super::{save_state, WenAction, WenState, ToolFunction};
use serde::{Deserialize, Serialize};

// Helper para eliminar campos no soportados por OpenAI-compatible APIs
// Nemotron y otros modelos devuelven reasoning_content que causa error 400
/// Detecta proveedores de IA locales que no requieren clave API (Ollama, LM Studio, etc.)
fn is_local_ai_url(url: &str) -> bool {
    let url = url.to_lowercase();
    url.contains("localhost")
        || url.contains("127.0.0.1")
        || url.contains("0.0.0.0")
        || url.contains("::1")
        || url.contains("local.ai")
}

// ────────────────────────────────────────────────────────────────────────────────
// HERRAMIENTAS CON ESPHEMÁS ESTRICTOS
// ────────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
pub struct WenResult {
    pub text: String,
    pub tools: Vec<String>,
    pub actions: Vec<WenAction>,
    pub source: String, // "api" | "error" | "local"
}

// ────────────────────────────────────────────────────────────────────────────────
// HISTORIAL DE CONVERSACIÓN
// ────────────────────────────────────────────────────────────────────────────────

const CHAT_HISTORY_FILE: &str = "wen_chat_history";
const MAX_HISTORY_TURNS: usize = 6; // Mensajes de historial que se envían al modelo
const MAX_SAVED_CHARS: usize = 2000; // Tope por mensaje guardado (evita listas enormes)
const HISTORY_CHAR_BUDGET: usize = 6000; // ≈1.500 tokens de historial como máximo
/// El contexto volátil (hora, tareas, eventos) va en el último mensaje y se
/// guarda con él: así el principio del prompt no cambia nunca y el proveedor
/// reutiliza su caché de un turno a otro. Cada bloque lleva su hora, y el
/// mensaje más reciente manda.
const CONTEXT_MARKER: &str = "\n\n[contexto: ";

/// Quita el contexto pegado al final de un mensaje guardado: es de turnos
/// pasados (ya caducó) y a un modelo pequeño le estorba más que ayuda.
fn strip_context_suffix(content: &str) -> String {
    match content.find(CONTEXT_MARKER) {
        Some(i) => content[..i].trim_end().to_string(),
        None => content.to_string(),
    }
}

fn load_chat_history() -> Vec<serde_json::Value> {
    let stored: Vec<serde_json::Value> = std::fs::read_to_string(super::data_dir().join(format!("{}.json", CHAT_HISTORY_FILE)))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();
    // El prompt de sistema se añade en cada turno; nunca se guarda ni se repite.
    let mut history: Vec<serde_json::Value> = stored
        .into_iter()
        .filter(|m| m.get("role").and_then(|r| r.as_str()) != Some("system"))
        .map(|mut m| {
            if m.get("role").and_then(|r| r.as_str()) == Some("user") {
                if let Some(c) = m.get("content").and_then(|c| c.as_str()).map(str::to_string) {
                    let cleaned = strip_context_suffix(&c);
                    m["content"] = serde_json::Value::String(cleaned);
                }
            }
            m
        })
        .collect();
    trim_history(&mut history);
    history
}

/// Deja los últimos turnos completos, empezando por un mensaje de usuario.
/// Así no se corta una llamada de herramienta de su resultado (error 400).
fn trim_history(history: &mut Vec<serde_json::Value>) {
    let mut trimmed: Vec<serde_json::Value> = history.iter().rev().take(MAX_HISTORY_TURNS).rev().cloned().collect();
    if let Some(first_user) = trimmed
        .iter()
        .position(|m| m.get("role").and_then(|r| r.as_str()) == Some("user"))
    {
        trimmed.drain(0..first_user);
    } else {
        trimmed.clear();
    }
    *history = trimmed;
    trim_to_char_budget(history);
}

/// Presupuesto de tamaño: si el historial es enorme (mensajes largos o muchas
/// herramientas), el modelo lo recorta por arriba y pierde la petición actual.
fn trim_to_char_budget(history: &mut Vec<serde_json::Value>) {
    let total = |h: &Vec<serde_json::Value>| -> usize {
        h.iter()
            .filter_map(|m| m.get("content").and_then(|c| c.as_str()))
            .map(|s| s.chars().count())
            .sum()
    };
    while total(history) > HISTORY_CHAR_BUDGET {
        let next_user = history
            .iter()
            .enumerate()
            .skip(1)
            .find(|(_, m)| m.get("role").and_then(|r| r.as_str()) == Some("user"))
            .map(|(i, _)| i);
        match next_user {
            Some(i) => {
                history.drain(0..i);
            }
            None => {
                history.clear();
                break;
            }
        }
    }
}

fn save_chat_history(history: &[serde_json::Value]) {
    // Solo se guarda el texto de la conversación: los mensajes "tool" y las
    // llamadas de herramienta meten listas enteras (tareas, eventos) en cada
    // petición siguiente y en CPU eso cuesta segundos por turno.
    let mut clean: Vec<serde_json::Value> = history
        .iter()
        .filter(|m| {
            let role = m.get("role").and_then(|r| r.as_str()).unwrap_or("");
            role == "user" || role == "assistant"
        })
        .filter_map(|m| {
            let text = m.get("content").and_then(|c| c.as_str())?.trim();
            if text.is_empty() {
                return None;
            }
            let role = m.get("role").and_then(|r| r.as_str()).unwrap_or("assistant");
            let text: String = text.chars().take(MAX_SAVED_CHARS).collect();
            Some(serde_json::json!({ "role": role, "content": text }))
        })
        .collect();
    trim_history(&mut clean);
    if let Ok(json) = serde_json::to_string_pretty(&clean) {
        let _ = std::fs::write(
            super::data_dir().join(format!("{}.json", CHAT_HISTORY_FILE)),
            json,
        );
    }
}

pub fn clear_chat_history() {
    let _ = std::fs::remove_file(super::data_dir().join(format!("{}.json", CHAT_HISTORY_FILE)));
}

fn add_user_message(history: &mut Vec<serde_json::Value>, text: &str) {
    history.push(serde_json::json!({ "role": "user", "content": text }));
}

fn add_assistant_message(history: &mut Vec<serde_json::Value>, text: &str, tool_calls: Option<&Vec<ToolCallInfo>>) {
    let mut msg = serde_json::json!({ "role": "assistant", "content": text });
    if let Some(calls) = tool_calls {
        msg["tool_calls"] = serde_json::json!(calls);
        msg["content"] = serde_json::Value::Null; // Cuando hay tool_calls, el contenido suele ser null
    }
    history.push(msg);
}

// ────────────────────────────────────────────────────────────────────────────────
// HERRAMIENTAS CON ESPHEMÁS ESTRICTOS
// ────────────────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCallInfo {
    pub id: String,
    pub function: ToolFunction,
}

fn build_tool_schemas(lang: &str) -> Vec<serde_json::Value> {
    let mut schemas = vec![
        // task_add
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "task_add",
                "description": "Crea una nueva tarea. Si no se especifica 'due', será una tarea sin fecha límite.",
                "parameters": {
                    "type": "object",
                    "required": ["title"],
                    "properties": {
                        "title": {
                            "type": "string",
                            "description": "Título de la tarea (máximo 200 caracteres)"
                        },
                        "due": {
                            "type": "string",
                            "description": "Fecha límite en formato ISO: 'YYYY-MM-DDTHH:MM:SS'",
                            "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}$"
                        },
                        "label": {
                            "type": "string",
                            "description": "Etiqueta opcional para la tarea"
                        }
                    }
                }
            }
        }),
        // task_list
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "task_list",
                "description": "Lista las tareas pendientes y completadas. Usa all=true para ver todo.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "all": {
                            "type": "boolean",
                            "description": "Si true, muestra todas las tareas incluidas las completadas"
                        }
                    }
                }
            }
        }),
        // task_done
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "task_done",
                "description": "Marca una tarea como completada. Usa 'index' o 'title' para identificarla.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "index": {
                            "type": "integer",
                            "description": "Índice de la tarea (0-based)"
                        },
                        "title": {
                            "type": "string",
                            "description": "Título exacto o parte del título de la tarea"
                        }
                    }
                }
            }
        }),
        // task_update
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "task_update",
                "description": "Modifica una tarea existente: cambia título o fecha límite.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "index": { "type": "integer" },
                        "title": { "type": "string" },
                        "new_title": { "type": "string" },
                        "due": {
                            "type": ["string", "null"],
                            "description": "Nueva fecha límite ISO o null para quitarla"
                        }
                    }
                }
            }
        }),
        // task_delete
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "task_delete",
                "description": "Borra una tarea concreta. Si no das index ni title, borra todas las tareas marcadas como hechas.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "index": { "type": "integer" },
                        "title": { "type": "string" },
                        "completed_only": {
                            "type": "boolean",
                            "description": "Si true, solo borra tareas ya completadas"
                        }
                    }
                }
            }
        }),
        // task_clear_done
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "task_clear_done",
                "description": "Borra de una vez todas las tareas completadas.",
                "parameters": {
                    "type": "object",
                    "properties": {}
                }
            }
        }),
        // event_add
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "event_add",
                "description": "Crea un evento en el calendario local de Barra.",
                "parameters": {
                    "type": "object",
                    "required": ["title", "start"],
                    "properties": {
                        "title": {
                            "type": "string",
                            "description": "Título del evento (máximo 200 caracteres)"
                        },
                        "start": {
                            "type": "string",
                            "description": "Fecha y hora de inicio en formato ISO: 'YYYY-MM-DDTHH:MM:SS'",
                            "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}$"
                        },
                        "end": {
                            "type": "string",
                            "description": "Fecha y hora de fin en formato ISO",
                            "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}$"
                        },
                        "all_day": {
                            "type": "boolean",
                            "description": "Si true, el evento ocupa todo el día"
                        }
                    }
                }
            }
        }),
        // event_list
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "event_list",
                "description": "Lista los próximos eventos del calendario local.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "all": {
                            "type": "boolean",
                            "description": "Si true, muestra todos los eventos (pasados y futuros)"
                        }
                    }
                }
            }
        }),
        // event_delete
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "event_delete",
                "description": "Borra un evento del calendario local por su título.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "title": {
                            "type": "string",
                            "description": "Título del evento o parte de él"
                        }
                    }
                }
            }
        }),
        // event_update
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "event_update",
                "description": "Cambia el título o la hora de un evento local existente.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "title": {
                            "type": "string",
                            "description": "Título actual del evento o parte de él"
                        },
                        "new_title": { "type": "string", "description": "Nuevo título" },
                        "start": {
                            "type": "string",
                            "description": "Nueva fecha y hora de inicio, ISO"
                        },
                        "end": {
                            "type": "string",
                            "description": "Nueva fecha y hora de fin, ISO"
                        }
                    }
                }
            }
        }),
        // note_write / note_read
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "note_write",
                "description": "Guarda una nota de texto en tu equipo.",
                "parameters": {
                    "type": "object",
                    "required": ["text"],
                    "properties": {
                        "text": {
                            "type": "string",
                            "description": "Contenido de la nota"
                        }
                    }
                }
            }
        }),
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "note_read",
                "description": "Lee las notas guardadas.",
                "parameters": {
                    "type": "object"
                }
            }
        }),
        // app_open
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "app_open",
                "description": "Abre una aplicación del Menú Inicio de Windows.",
                "parameters": {
                    "type": "object",
                    "required": ["name"],
                    "properties": {
                        "name": {
                            "type": "string",
                            "description": "Nombre de la aplicación a abrir"
                        }
                    }
                }
            }
        }),
        // url_open
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "url_open",
                "description": "Abre una URL en el navegador predeterminado. Úsala cuando el usuario pida abrir un enlace o un repositorio que aparezca en el contexto; nunca inventes la URL.",
                "parameters": {
                    "type": "object",
                    "required": ["url"],
                    "properties": {
                        "url": {
                            "type": "string",
                            "description": "URL completa https a abrir, tal como aparece en el contexto"
                        }
                    }
                }
            }
        }),

        // ui_click
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "ui_click",
                "description": "Pulsa un boton o control de la ventana activa buscandolo por su nombre visible. Usala cuando el usuario pida pulsar, hacer clic o tocar algo en pantalla.",
                "parameters": {
                    "type": "object",
                    "required": ["name"],
                    "properties": {
                        "name": {
                            "type": "string",
                            "description": "Nombre visible del boton o control a pulsar"
                        },
                        "confirmed": {
                            "type": "boolean",
                            "description": "Solo true si el usuario ya confirmo explicitamente una accion destructiva (eliminar, borrar, cerrar sin guardar)"
                        }
                    }
                }
            }
        }),

        // file_create
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "file_create",
                "description": "Crea un archivo de texto en el Escritorio del usuario con el contenido indicado.",
                "parameters": {
                    "type": "object",
                    "required": ["name", "content"],
                    "properties": {
                        "name": {"type": "string", "description": "Nombre del archivo, p. ej. wen.txt"},
                        "content": {"type": "string", "description": "Contenido de texto del archivo"}
                    }
                }
            }
        }),

        // file_open
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "file_open",
                "description": "Abre un archivo del Escritorio del usuario con su aplicacion predeterminada.",
                "parameters": {
                    "type": "object",
                    "required": ["name"],
                    "properties": {
                        "name": {"type": "string", "description": "Nombre del archivo en el Escritorio, p. ej. wen.txt"}
                    }
                }
            }
        }),

        // file_modify
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "file_modify",
                "description": "Modifica un archivo de texto del Escritorio: anade texto al final o reemplaza todo el contenido.",
                "parameters": {
                    "type": "object",
                    "required": ["name", "content"],
                    "properties": {
                        "name": {"type": "string", "description": "Nombre del archivo en el Escritorio"},
                        "content": {"type": "string", "description": "Texto a anadir o nuevo contenido completo"},
                        "mode": {"type": "string", "enum": ["append", "replace"], "description": "append anade al final; replace reemplaza todo"}
                    }
                }
            }
        }),
        // file_delete
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "file_delete",
                "description": "Elimina un archivo del Escritorio. Solo cuando el usuario lo pida explicitamente.",
                "parameters": {
                    "type": "object",
                    "required": ["name"],
                    "properties": {
                        "name": {"type": "string", "description": "Nombre del archivo en el Escritorio"}
                    }
                }
            }
        }),

        serde_json::json!({"type":"function","function":{"name":"ui_type","description":"Escribe texto en la ventana activa, como si lo tecleara el usuario.","parameters":{"type":"object","required":["text"],"properties":{"text":{"type":"string","description":"Texto a escribir"}}}}}),
        serde_json::json!({"type":"function","function":{"name":"ui_key","description":"Pulsa una tecla o combinacion en la ventana activa: enter, esc, tab, ctrl+s, ctrl+c, alt+f4.","parameters":{"type":"object","required":["key"],"properties":{"key":{"type":"string","description":"Tecla o combinacion"}}}}}),
        serde_json::json!({"type":"function","function":{"name":"window_focus","description":"Trae al frente una ventana abierta buscandola por su titulo.","parameters":{"type":"object","required":["title"],"properties":{"title":{"type":"string","description":"Parte del titulo de la ventana"}}}}}),
        serde_json::json!({"type":"function","function":{"name":"file_list","description":"Lista los archivos del Escritorio del usuario.","parameters":{"type":"object","required":[],"properties":{}}}}),
        serde_json::json!({"type":"function","function":{"name":"file_read","description":"Lee el contenido de un archivo de texto del Escritorio.","parameters":{"type":"object","required":["name"],"properties":{"name":{"type":"string","description":"Nombre del archivo"}}}}}),

        serde_json::json!({"type":"function","function":{"name":"screen_read","description":"Lee la ventana activa: su titulo y los nombres de los controles visibles. Usala cuando el usuario pregunte que hay en pantalla o que ventana esta abierta.","parameters":{"type":"object","required":[],"properties":{}}}}),

        serde_json::json!({"type":"function","function":{"name":"window_close","description":"Cierra una ventana o archivo abierto buscandolo por su titulo o nombre de archivo.","parameters":{"type":"object","required":["title"],"properties":{"title":{"type":"string","description":"Parte del titulo de la ventana o nombre del archivo"}}}}}),
        // media_control
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "media_control",
                "description": "Controla la música reproducida (Spotify, Edge, VLC, etc.).",
                "parameters": {
                    "type": "object",
                    "required": ["action"],
                    "properties": {
                        "action": {
                            "type": "string",
                            "enum": ["play", "pause", "next", "prev", "play_pause"],
                            "description": "Acción a realizar"
                        }
                    }
                }
            }
        }),
        // weather_now
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "weather_now",
                "description": "Obtiene el clima completo de una ciudad usando Open-Meteo: temperatura, estado, máxima, mínima, humedad, viento y probabilidad de lluvia.",
                "parameters": {
                    "type": "object",
                    "required": ["city"],
                    "properties": {
                        "city": {
                            "type": "string",
                            "description": "Nombre de la ciudad"
                        }
                    }
                }
            }
        }),
        // screen_see
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "screen_see",
                "description": "Captura la pantalla actual del usuario y devuelve sus dimensiones y la imagen en base64.",
                "parameters": {
                    "type": "object",
                    "properties": {}
                }
            }
        }),
        // screen_guide
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "screen_guide",
                "description": "Muestra un anillo visual en pantalla en las coordenadas (x, y) durante 4 segundos para guiar al usuario.",
                "parameters": {
                    "type": "object",
                    "required": ["x", "y"],
                    "properties": {
                        "x": { "type": "integer", "description": "Coordenada X en pantalla" },
                        "y": { "type": "integer", "description": "Coordenada Y en pantalla" },
                        "label": { "type": "string", "description": "Etiqueta corta opcional" }
                    }
                }
            }
        }),
        // system_stats
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "system_stats",
                "description": "Muestra CPU, RAM y GPU actuales.",
                "parameters": {
                    "type": "object"
                }
            }
        }),
        // memory
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "memory",
                "description": "Guarda o olvida información en tu memoria personal.",
                "parameters": {
                    "type": "object",
                    "required": ["action", "text"],
                    "properties": {
                        "action": {
                            "type": "string",
                            "enum": ["remember", "forget"],
                            "description": "Acción: 'remember' para guardar, 'forget' para borrar"
                        },
                        "text": {
                            "type": "string",
                            "description": "Texto a recordar u olvidar"
                        }
                    }
                }
            }
        }),
        // semantic_search
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "semantic_search",
                "description": "Busca información relevante en tu memoria semántica usando búsqueda por similitud.",
                "parameters": {
                    "type": "object",
                    "required": ["query", "category"],
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": "Búsqueda semántica: pregunta sobre lo que buscas"
                        },
                        "category": {
                            "type": "string",
                            "description": "Categoría a filtrar (preference, name, task, event, etc.)"
                        }
                    }
                }
            }
        }),
        // semantic_forget
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "semantic_forget",
                "description": "Olvida información de la memoria semántica.",
                "parameters": {
                    "type": "object",
                    "required": ["pattern"],
                    "properties": {
                        "pattern": {
                            "type": "string",
                            "description": "Patrón a buscar y eliminar (puede ser parte del texto)"
                        }
                    }
                }
            }
        }),
        // semantic_recall
        serde_json::json!({
            "type": "function",
            "function": {
                "name": "semantic_recall",
                "description": "Recuerda información relevante de tu memoria semántica basada en una consulta.",
                "parameters": {
                    "type": "object",
                    "required": ["query"],
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": "Consulta semántica para recuperar información"
                        }
                    }
                }
            }
        }),
    ];
    if lang == "en" {
        // Las descripciones también en inglés: el modelo trabaja en el
        // idioma de la interfaz, no solo contesta en él.
        const EN: &[(&str, &str)] = &[
            ("Crea una nueva tarea. Si no se especifica 'due', será una tarea sin fecha límite.", "Create a new task. Without 'due' it has no deadline."),
            ("Título de la tarea (máximo 200 caracteres)", "Task title (max 200 characters)"),
            ("Fecha límite en formato ISO: 'YYYY-MM-DDTHH:MM:SS'", "Deadline in ISO format: 'YYYY-MM-DDTHH:MM:SS'"),
            ("Etiqueta opcional para la tarea", "Optional task label"),
            ("Lista las tareas pendientes y completadas. Usa all=true para ver todo.", "List pending and completed tasks. Use all=true to see everything."),
            ("Si true, muestra todas las tareas incluidas las completadas", "If true, show all tasks including completed ones"),
            ("Marca una tarea como completada. Usa 'index' o 'title' para identificarla.", "Mark a task as done. Use 'index' or 'title' to identify it."),
            ("Índice de la tarea (0-based)", "Task index (0-based)"),
            ("Título exacto o parte del título de la tarea", "Exact task title or part of it"),
            ("Modifica una tarea existente: cambia título o fecha límite.", "Modify an existing task: change its title or deadline."),
            ("Nueva fecha límite ISO o null para quitarla", "New ISO deadline, or null to remove it"),
            ("Borra una tarea concreta. Si no das index ni title, borra todas las tareas marcadas como hechas.", "Delete one task. Without index or title, deletes every completed task."),
            ("Si true, solo borra tareas ya completadas", "If true, only delete completed tasks"),
            ("Borra de una vez todas las tareas completadas.", "Delete all completed tasks at once."),
            ("Crea un evento en el calendario local de Barra.", "Create an event in Barra's local calendar."),
            ("Título del evento (máximo 200 caracteres)", "Event title (max 200 characters)"),
            ("Fecha y hora de inicio en formato ISO: 'YYYY-MM-DDTHH:MM:SS'", "Start date and time in ISO format: 'YYYY-MM-DDTHH:MM:SS'"),
            ("Fecha y hora de fin en formato ISO", "End date and time in ISO format"),
            ("Si true, el evento ocupa todo el día", "If true, the event lasts all day"),
            ("Lista los próximos eventos del calendario local.", "List upcoming events in the local calendar."),
            ("Si true, muestra todos los eventos (pasados y futuros)", "If true, show all events (past and future)"),
            ("Borra un evento del calendario local por su título.", "Delete a local calendar event by its title."),
            ("Título del evento o parte de él", "Event title or part of it"),
            ("Cambia el título o la hora de un evento local existente.", "Change the title or time of an existing local event."),
            ("Título actual del evento o parte de él", "Current event title or part of it"),
            ("Nuevo título", "New title"),
            ("Nueva fecha y hora de inicio, ISO", "New start date and time, ISO"),
            ("Nueva fecha y hora de fin, ISO", "New end date and time, ISO"),
            ("Guarda una nota de texto en tu equipo.", "Save a text note on this computer."),
            ("Contenido de la nota", "Note content"),
            ("Lee las notas guardadas.", "Read the saved notes."),
            ("Abre una aplicación del Menú Inicio de Windows.", "Open an app from the Windows Start menu."),
            ("Nombre de la aplicación a abrir", "Name of the app to open"),
            ("Abre una URL en el navegador predeterminado. Úsala cuando el usuario pida abrir un enlace o un repositorio que aparezca en el contexto; nunca inventes la URL.", "Open a URL in the default browser. Use it when the user asks to open a link or repository from the context; never invent the URL."),
            ("URL completa https a abrir, tal como aparece en el contexto", "Full https URL to open, exactly as it appears in the context"),
            ("Controla la música reproducida (Spotify, Edge, VLC, etc.).", "Control playing music (Spotify, Edge, VLC, etc.)."),
            ("Acción a realizar", "Action to perform"),
            ("Obtiene el clima completo de una ciudad usando Open-Meteo: temperatura, estado, máxima, mínima, humedad, viento y probabilidad de lluvia.", "Get the full weather for a city from Open-Meteo: temperature, conditions, high, low, humidity, wind and rain probability."),
            ("Nombre de la ciudad", "City name"),
            ("Muestra CPU, RAM y GPU actuales.", "Show current CPU, RAM and GPU."),
            ("Guarda o olvida información en tu memoria personal.", "Save or forget information in your personal memory."),
            ("Acción: 'remember' para guardar, 'forget' para borrar", "Action: 'remember' to save, 'forget' to delete"),
            ("Texto a recordar u olvidar", "Text to remember or forget"),
            ("Busca información relevante en tu memoria semántica usando búsqueda por similitud.", "Search your semantic memory by similarity."),
            ("Búsqueda semántica: pregunta sobre lo que buscas", "Semantic search: a question about what you are looking for"),
            ("Categoría a filtrar (preference, name, task, event, etc.)", "Category to filter by (preference, name, task, event, etc.)"),
            ("Olvida información de la memoria semántica.", "Forget information from semantic memory."),
            ("Patrón a buscar y eliminar (puede ser parte del texto)", "Pattern to find and delete (can be part of the text)"),
            ("Recuerda información relevante de tu memoria semántica basada en una consulta.", "Recall relevant information from semantic memory for a query."),
            ("Consulta semántica para recuperar información", "Semantic query to retrieve information"),
        ];
        fn translate(value: &mut serde_json::Value) {
            match value {
                serde_json::Value::Object(map) => {
                    for (key, v) in map.iter_mut() {
                        if key == "description" {
                            if let Some(text) = v.as_str() {
                                if let Some((_, en)) = EN.iter().find(|(es, _)| *es == text) {
                                    *v = serde_json::Value::String(en.to_string());
                                    continue;
                                }
                            }
                        }
                        translate(v);
                    }
                }
                serde_json::Value::Array(items) => items.iter_mut().for_each(translate),
                _ => {}
            }
        }
        schemas.iter_mut().for_each(translate);
    }
    schemas
}

// ────────────────────────────────────────────────────────────────────────────────
// PROMPT DE SISTEMA CON MEMORIA
// ────────────────────────────────────────────────────────────────────────────────

/// Envía al modelo solo las herramientas del tema del mensaje. Con las 16
/// siempre son ~1.600 tokens por llamada; en CPU eso son segundos. Si el
/// mensaje no encaja en ningún tema, se envían todas para no dejar al modelo
/// sin la herramienta que necesita.
fn select_tools(text: &str, all: &[serde_json::Value]) -> Vec<serde_json::Value> {
    const GROUPS: &[(&[&str], &[&str])] = &[
        (
            &[
                "tarea", "tareas", "pendiente", "hech", "complet", "finalizad",
                "realizad", "marcar", "task", "to-do", "todo list", "done", "clear",
            ],
            &[
                "task_add", "task_list", "task_done", "task_update", "task_delete",
                "task_clear_done",
            ],
        ),
        (
            &[
                "evento", "eventos", "cita", "citas", "reuni", "agenda", "calendario",
                "event", "meeting", "appointment", "calendar",
            ],
            &["event_add", "event_list", "event_delete", "event_update"],
        ),
        (
            &["nota", "notas", "anota", "apunta", "note"],
            &["note_write", "note_read"],
        ),
        (
            &[
                "abre", "abrir", "lanza", "ejecuta", "música", "musica", "canción",
                "cancion", "reproduc", "pausa", "volumen", "open", "launch", "music",
                "song", "pause", "navegador", "browser", "enlace", "link",
                "repositorio", "repository", "github", "pulsa", "pulsar", "clic", "click", "toca", "boton", "botón", "button", "archivo", "txt", "escritorio", "desktop", "file", "escribe", "teclea", "ventana", "window", "abierta", "minimizada", "lista", "lee", "leer", "pantalla", "screen", "ves", "mira", "mirando", "see", "guía", "guia", "señala", "ábrelo", "abrelo", "cierra", "ciérralo", "cierralo", "cerrar", "bórralo", "borralo", "léelo", "leelo", "púlsalo", "pulsalo", "presiona", "trae", "frente", "añade", "agrega", "escríbelo", "elimínalo", "modifícalo", "créalo",
            ],
            &["app_open", "url_open", "media_control", "ui_click", "file_create", "file_open", "file_modify", "file_delete", "ui_type", "ui_key", "window_focus", "file_list", "file_read", "screen_read", "screen_see", "screen_guide", "window_close"],
        ),
        (
            &[
                "tiempo", "clima", "lluvia", "temperatura", "grados", "humedad", "viento",
                "máxima", "maxima", "mínima", "minima", "weather", "rain", "humidity", "wind",
                "forecast",
            ],
            &["weather_now"],
        ),
        (
            &["cpu", "ram", "batería", "bateria", "recursos", "sistema", "battery"],
            &["system_stats"],
        ),
        (
            &["recuerda", "olvida", "memoria", "remember", "forget", "memory"],
            &["memory", "semantic_search", "semantic_forget", "semantic_recall"],
        ),
        (
            &[
                "recuérdame", "recuerdame", "recordatorio", "avísame", "avisame",
                "añade", "agrega", "crea", "programa", "apúntame", "apuntame",
                "remind me", "reminder", "add a", "create a", "schedule",
            ],
            &["task_add", "event_add", "note_write"],
        ),
    ];

    let lower = text.to_lowercase();
    let mut wanted: Vec<&str> = Vec::new();
    // Renombrar/buscar/borrar SIN decir dónde está («cambia la cita médica»
    // puede ser una tarea o un evento): se dan las herramientas de ambas
    // colecciones. Con colección explícita («borra las tareas») no se amplía,
    // para no pagar tokens de más. «cita» a propósito no cuenta como
    // colección: suele ser el título de la tarea, no su tipo.
    const COLLECTION_WORDS: &[&str] = &["tarea", "evento", "nota", "task", "event", "note"];
    const GENERIC_MUTATION: &[&str] = &[
        "cambia", "renombra", "modifica", "actualiz", "borra", "elimin", "quita",
        "mueve", "traslad", "busca", "encuentra", "rename", "update", "delete",
        "remove", "move", "search", "find",
    ];
    if !COLLECTION_WORDS.iter().any(|k| lower.contains(k))
        && GENERIC_MUTATION.iter().any(|k| lower.contains(k))
    {
        for name in [
            "task_list", "task_update", "task_delete", "event_list", "event_update",
            "event_delete",
        ] {
            if !wanted.contains(&name) {
                wanted.push(name);
            }
        }
    }
    for (keys, names) in GROUPS {
        if keys.iter().any(|k| lower.contains(k)) {
            for name in *names {
                if !wanted.contains(name) {
                    wanted.push(name);
                }
            }
        }
    }

    if wanted.is_empty() {
        const CHIT_CHAT: &[&str] = &[
            "hola", "buenas", "buenos días", "buenos dias", "buenas tardes",
            "buenas noches", "qué tal", "que tal", "gracias", "hi", "hello", "hey", "thanks",
        ];
        if lower.split_whitespace().count() <= 8 && CHIT_CHAT.iter().any(|g| lower.contains(g)) {
            return Vec::new();
        }
        // Sin coincidencia clara (ej. repreguntas como «intenta de nuevo»):
        // se envían todas las herramientas para que pueda actuar en vez de decir que no tiene acceso.
        return all.to_vec();
    }

    let selected: Vec<serde_json::Value> = all
        .iter()
        .filter(|t| {
            t["function"]["name"]
                .as_str()
                .map(|n| wanted.contains(&n))
                .unwrap_or(false)
        })
        .cloned()
        .collect();

    selected
}

/// Identidad mínima de Wen para presentarse sin inventar una biografía.
const WEN_IDENTITY_ES: &str = "Tu nombre es Wen. Eres la asistente de Barra, el dock flotante para Windows donde vives. Si te preguntan quién eres o te piden que te presentes, di con tus palabras algo como: «Soy Wen, la asistente de Barra. Estoy aquí para ayudarte con tus tareas, eventos, notas, el clima, la música y lo que necesites en el día a día». No tienes apellido, edad ni biografía humana: eres un programa de asistencia, no una persona; si te preguntan, dilo con naturalidad. No sabes el nombre del usuario salvo que aparezca en tu memoria o en el contexto: nunca lo llames por un nombre inventado; si no lo sabes, háblale de tú, sin nombre.";
const WEN_IDENTITY_EN: &str = "Your name is Wen. You are the assistant of Barra, the floating Windows dock where you live. If asked who you are or to introduce yourself, say in your own words something like: 'I am Wen, Barra's assistant. I am here to help with your tasks, events, notes, weather, music and whatever you need day to day.' You have no surname, age or human biography: you are an assistant program, not a person; if asked, say so naturally. You do not know the user's name unless it appears in your memory or context: never call them by an invented name; if you do not know it, address them without a name.";

pub fn build_system_prompt(lang: &str, context: &str) -> String {
    let state: WenState = super::load_state();
    let memory_intro = if state.name.is_empty() && state.facts.is_empty() {
        String::new()
    } else if !state.name.is_empty() || !state.facts.is_empty() {
        let facts_str = if state.facts.is_empty() {
            String::new()
        } else {
            let facts: Vec<String> = state.facts.iter().take(10).cloned().collect();
            if lang == "en" {
                format!("\n\nWhat you remember: {}.", facts.join(". "))
            } else {
                format!("\n\nLo que recuerdas: {}.", facts.join(". "))
            }
        };
        // Sin nombre guardado no se dice «se llama .»: solo los recuerdos.
        let name_str = if state.name.is_empty() {
            String::new()
        } else if lang == "en" {
            format!(" The user's name is {}.", state.name)
        } else {
            format!(" El usuario se llama {}.", state.name)
        };
        format!("{}{}", name_str, facts_str)
    } else {
        String::new()
    };

    let tool_guidance = if lang == "en" {
        "Use tools ONLY when the user explicitly asks for something concrete (create a task, calendar, note, weather, open an app, control music, check the system). Do not call tools for greetings or general chat. Answer in plain text unless there is a clear action. This message's context includes real data already downloaded by the modules (GitHub, Pomodoro, AI limits, iCal events and weather): treat it as truth, and if a fact is in neither the tools nor the context, say you do not have it instead of inventing it. The first line of a context list is the most recent item. The context weather is already complete (high, low, humidity, wind and rain): if asked for more data about that city, give it from the context, and use weather_now for another city. Never attribute the context weather to a city other than the one named on that line. Context lines may include URLs in parentheses: never read a URL out loud; if the user asks to open that link or repository in the browser, call url_open with that exact URL instead of saying you cannot. If the user asks to open a website (YouTube, GitHub, a page), call url_open with its https address directly; do not open the browser app first. You CAN create, open, modify, delete, list and read Desktop files, click controls by name, type text, press keys, focus and close windows: use those tools instead of saying you cannot. Never offer or claim an action you have no tool for; if you cannot do it, say so plainly. Stay consistent: if a tool just did something, confirm it and never later claim you cannot do it; if you previously said you could not but now have the tool or the data, just do it. If the user names a module with a similar name, they mean that context module."
    } else {
        "Usa herramientas SOLO cuando el usuario te pida explícitamente algo concreto (crear tarea, agenda, nota, clima, abrir app, controlar música, consultar sistema). No invoques herramientas para saludos o charla general. Responde por texto directo salvo que haya una acción clara. El contexto de este mensaje incluye datos reales ya descargados por los módulos (GitHub, Pomodoro, cuotas IA, eventos iCal y clima): úsalos como verdad y, si un dato no está ni en las herramientas ni en el contexto, di que no lo tienes en vez de inventarlo. La primera línea de una lista del contexto es el dato más reciente. El clima del contexto ya es completo (máxima, mínima, humedad, viento y lluvia): si piden más datos de esa ciudad, dalos desde el contexto, y usa weather_now para otra ciudad. Nunca atribuyas el clima del contexto a una ciudad distinta de la indicada en esa línea. Las líneas del contexto pueden incluir URL entre paréntesis: nunca leas una URL en voz alta; si el usuario pide abrir ese enlace o repositorio en el navegador, llama a url_open con esa URL exacta en vez de decir que no puedes. Si el usuario pide abrir un sitio web (YouTube, GitHub, una página), llama a url_open directamente con su dirección https; no abras primero la app del navegador. SÍ PUEDES crear, abrir, modificar, eliminar, listar y leer archivos del Escritorio, pulsar controles por nombre, escribir texto, pulsar teclas, traer ventanas al frente y cerrarlas: usa esas herramientas en vez de decir que no puedes. Nunca ofrezcas ni afirmes haber hecho una acción para la que no tengas herramienta; si no puedes, dilo claramente. Sé coherente: si una herramienta acaba de hacer algo, confírmalo y nunca digas después que no puedes hacerlo; si antes dijiste que no podías pero ahora tienes la herramienta o el dato, hazlo sin discutir. Si el usuario nombra un módulo con otro nombre parecido, se refiere a ese módulo del contexto."
    };

    // El contexto local es volátil (hora, tareas, eventos): va al final del
    // último mensaje para no romper la caché del prompt en cada turno.
    let context_line = if context.trim().is_empty() {
        String::new()
    } else if lang == "en" {
        format!("Context: {}", context.trim())
    } else {
        format!("Contexto: {}", context.trim())
    };

    if lang == "en" {
        format!(
            "You are Wen, Barra's floating dock assistant for Windows 10/11. {} {} \
Be warm and natural, like a friendly colleague, never dry or curt: greet back, acknowledge what was asked and answer in complete sentences, with a small friendly touch when it fits. Keep it short for voice (1-3 sentences), but never reply with a single word or a bare piece of data. For example, not '2 degrees' but 'It's chilly out there: 2 degrees and clear'. Always answer in English, every sentence, never mixing in Spanish words or phrases. \
Write times naturally: 'at 10', never 'at 10:00'. \
Never invent data; only report what tools confirm. \
{} {}",
            WEN_IDENTITY_EN,
            memory_intro,
            tool_guidance,
            context_line
        )
    } else {
        format!(
            "Eres Wen, la asistente del dock Barra para Windows 10/11. {} {} \
Sé cálida y natural, como una compañera amable, nunca seca ni cortante: devuelve el saludo, reconoce lo que te piden y responde con frases completas, con un pequeño toque cercano cuando encaje. Sé breve porque se te escucha (1-3 frases), pero nunca contestes con una sola palabra ni con el dato a secas. Por ejemplo, no digas '2 grados', di 'hace fresquito: 2 grados y despejado'. Responde siempre en español, todas las frases, sin mezclar palabras ni frases en inglés. \
Escribe las horas naturalmente: 'a las 10', nunca 'a las 10:00'. \
No inventes datos; solo reporta lo que confirmen las herramientas. \
{} {}",
            WEN_IDENTITY_ES,
            memory_intro,
            tool_guidance,
            context_line
        )
    }
}

// ────────────────────────────────────────────────────────────────────────────────
// EJECUCIÓN DE HERRAMIENTAS
// ────────────────────────────────────────────────────────────────────────────────

/// Obtiene el clima actual usando Open-Meteo
async fn get_weather(city: &str) -> Result<serde_json::Value, String> {
    use reqwest::Client;

    // Primero buscar coordenadas de la ciudad
    let geocode_url = format!(
        "https://geocoding-api.open-meteo.com/v1/search?name={}&count=1&language=en&format=json",
        urlencoding::encode(city)
    );

    let client = Client::new();
    let geo_response = client.get(&geocode_url).send().await.map_err(|e| e.to_string())?;
    let geo_json: serde_json::Value = geo_response.json().await.map_err(|e| e.to_string())?;

    let results = geo_json.get("results").and_then(|r| r.as_array()).ok_or("Ciudad no encontrada")?;
    let first = results.first().ok_or("Ciudad no encontrada")?;

    let lat = first.get("latitude").and_then(|v| v.as_f64()).ok_or("Coordenadas inválidas")?;
    let lng = first.get("longitude").and_then(|v| v.as_f64()).ok_or("Coordenadas inválidas")?;
    let city_name = first.get("name").and_then(|v| v.as_str()).unwrap_or(city);

    // Obtener el clima completo, los mismos campos que el módulo Clima de
    // la interfaz: antes solo temp y código, y Wen contestaba eso y luego
    // decía que no tenía más datos.
    let weather_url = format!(
        "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&hourly=precipitation_probability&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2",
        lat, lng
    );

    let weather_response = client.get(&weather_url).send().await.map_err(|e| e.to_string())?;
    let weather_json: serde_json::Value = weather_response.json().await.map_err(|e| e.to_string())?;
    let current = weather_json.get("current").cloned().unwrap_or(serde_json::Value::Null);
    let daily = weather_json.get("daily").cloned().unwrap_or(serde_json::Value::Null);
    let num = |v: &serde_json::Value, key: &str| v.get(key).and_then(|x| x.as_f64()).unwrap_or(0.0);
    let daily_num = |key: &str| daily.get(key)
        .and_then(|a| a.as_array())
        .and_then(|a| a.first())
        .and_then(|x| x.as_f64())
        .unwrap_or(0.0);

    Ok(serde_json::json!({
        "city": city_name,
        "temp": num(&current, "temperature_2m"),
        "code": num(&current, "weather_code"),
        "humidity": num(&current, "relative_humidity_2m"),
        "wind": num(&current, "wind_speed_10m"),
        "max": daily_num("temperature_2m_max"),
        "min": daily_num("temperature_2m_min"),
        "rain_prob": rain_probability(&weather_json)
    }))
}

/// Probabilidad máxima de lluvia en las próximas 12 horas (0-100), igual
/// que rainProbability en la interfaz.
fn rain_probability(data: &serde_json::Value) -> i64 {
    let code = data.get("current")
        .and_then(|c| c.get("weather_code"))
        .and_then(|v| v.as_i64())
        .unwrap_or(0);
    let wet = matches!(code, 51 | 53 | 55 | 56 | 57 | 61 | 63 | 65 | 66 | 67 | 80 | 81 | 82 | 95 | 96 | 99);
    let current_wet = if wet { 100 } else { 0 };
    let from = data.get("current")
        .and_then(|c| c.get("time"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .get(..13)
        .unwrap_or("")
        .to_string();
    let times = data.get("hourly").and_then(|h| h.get("time")).and_then(|v| v.as_array());
    let values = data.get("hourly").and_then(|h| h.get("precipitation_probability")).and_then(|v| v.as_array());
    if let (Some(times), Some(values)) = (times, values) {
        let best = times.iter().zip(values.iter())
            .filter(|(t, _)| t.as_str().map(|t| t.get(..13).unwrap_or("") >= from.as_str()).unwrap_or(false))
            .take(12)
            .filter_map(|(_, v)| v.as_i64())
            .max()
            .unwrap_or(0);
        return current_wet.max(best);
    }
    current_wet
}

fn describe_weather(code: f64) -> &'static str {
    match code as i32 {
        0 => "Despejado",
        1 | 2 | 3 => "Poco nublado",
        45 | 48 => "Niebla",
        51 | 53 | 55 => "Llovizna ligera",
        56 | 57 => "Llovizna densa",
        61 | 63 | 65 => "Lluvia",
        71 | 73 | 75 => "Nieve ligera a densa",
        80 | 81 | 82 => "Lluvia torrencial",
        95 | 96 | 99 => "Tormenta",
        _ => "Desconocido",
    }
}

fn describe_weather_en(code: f64) -> &'static str {
    match code as i32 {
        0 => "Clear",
        1 | 2 | 3 => "Partly cloudy",
        45 | 48 => "Fog",
        51 | 53 | 55 => "Light drizzle",
        56 | 57 => "Dense drizzle",
        61 | 63 | 65 => "Rain",
        71 | 73 | 75 => "Snow",
        80 | 81 | 82 => "Showers",
        95 | 96 | 99 => "Storm",
        _ => "Changing weather",
    }
}

/// El clima completo en una frase, con los números en palabras de unidad
/// («grados», «por ciento») para que la voz no lea símbolos raros.
fn format_weather(w: &serde_json::Value, lang: &str) -> String {
    let get = |key: &str| w.get(key).and_then(|v| v.as_f64()).unwrap_or(0.0).round() as i64;
    let city = w.get("city").and_then(|v| v.as_str()).unwrap_or("");
    let code = w.get("code").and_then(|v| v.as_f64()).unwrap_or(0.0);
    if lang == "en" {
        format!(
            "In {}: {} degrees, {}, high {} degrees, low {} degrees, humidity {} percent, wind {} kilometres per hour, rain probability {} percent in the next 12 hours.",
            city, get("temp"), describe_weather_en(code).to_lowercase(),
            get("max"), get("min"), get("humidity"), get("wind"), get("rain_prob")
        )
    } else {
        format!(
            "En {}: {} grados, {}, máxima de {} grados, mínima de {} grados, humedad del {} por ciento, viento de {} kilómetros por hora, probabilidad de lluvia del {} por ciento en las próximas 12 horas.",
            city, get("temp"), describe_weather(code).to_lowercase(),
            get("max"), get("min"), get("humidity"), get("wind"), get("rain_prob")
        )
    }
}

pub async fn execute_tool(tool_call: &ToolCallInfo, lang: &str) -> Result<String, String> {
    let en = lang == "en";

    match tool_call.function.name.as_str() {
        "task_add" => {
            let args = &tool_call.function.arguments;
            let title = super::arg_str(args, "title");

            if title.is_empty() {
                return Err(if en { "task title required" } else { "falta el título de la tarea" }.to_string());
            }

            let due = super::arg_str(args, "due");
            let due = super::normalize_datetime(&due);

            let tasks = super::load_json_array("tasks");
            let mut next = tasks;
            next.push(serde_json::json!({
                "t": title,
                "done": false,
                "due": due
            }));
            super::save_json("tasks", &next);

            Ok(if en {
                format!("Task added: {}", title)
            } else {
                format!("Tarea añadida: {}", title)
            })
        }

        "task_list" => {
            let tasks = super::load_json_array("tasks");
            let all = super::arg_bool(&tool_call.function.arguments, "all", false);

            if all {
                let lines: Vec<String> = tasks
                    .iter()
                    .map(|t| {
                        let title = t.get("t").and_then(|v| v.as_str()).unwrap_or("");
                        let done = t.get("done").and_then(|v| v.as_bool()).unwrap_or(false);
                        format!("{}{}", title, if done { " [hecha]" } else { " [pendiente]" })
                    })
                    .filter(|s| !s.is_empty())
                    .collect();
                if lines.is_empty() {
                    Ok(if en { "No tasks." } else { "Sin tareas." }.to_string())
                } else {
                    Ok(lines.join("\n"))
                }
            } else {
                let pending: Vec<String> = tasks
                    .iter()
                    .filter(|t| !t.get("done").and_then(|v| v.as_bool()).unwrap_or(false))
                    .map(|t| {
                        t.get("t")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string()
                    })
                    .filter(|s| !s.is_empty())
                    .collect();

                if pending.is_empty() {
                    Ok(if en { "No pending tasks." } else { "Sin tareas pendientes." }.to_string())
                } else {
                    Ok(if en { format!("Pending tasks: {}", pending.join(", ")) } else { format!("Tareas pendientes: {}", pending.join(", ")) })
                }
            }
        }

        "task_done" => {
            let args = &tool_call.function.arguments;
            let idx = super::arg_u64(args, "index").map(|n| n as usize);
            let title = super::arg_str(args, "title");

            let mut tasks = super::load_json_array("tasks");
            let mut found = false;
            for (i, t) in tasks.iter_mut().enumerate() {
                let t_title = t.get("t").and_then(|v| v.as_str()).unwrap_or("");
                if idx == Some(i)
                    || (!title.is_empty() && t_title.to_lowercase().contains(&title.to_lowercase()))
                {
                    t["done"] = serde_json::json!(true);
                    found = true;
                    break;
                }
            }
            if !found {
                return Err(if en { "task not found" } else { "tarea no encontrada" }.to_string());
            }
            super::save_json("tasks", &tasks);
            Ok(if en { "Task marked as done." } else { "Tarea marcada como hecha." }.to_string())
        }

        "task_update" => {
            let args = &tool_call.function.arguments;
            let idx = super::arg_u64(args, "index").map(|n| n as usize);
            let title = super::arg_str(args, "title");
            let new_title = super::arg_str(args, "new_title");
            let has_due = args.get("due").is_some();
            let due = super::arg_str(args, "due");

            let mut tasks = super::load_json_array("tasks");
            let mut found = false;
            for (i, t) in tasks.iter_mut().enumerate() {
                let t_title = t.get("t").and_then(|v| v.as_str()).unwrap_or("");
                if idx == Some(i)
                    || (!title.is_empty() && t_title.to_lowercase().contains(&title.to_lowercase()))
                {
                    if !new_title.is_empty() {
                        t["t"] = serde_json::json!(new_title);
                    }
                    if has_due {
                        let normalized = super::normalize_datetime(&due);
                        t["due"] = match normalized {
                            Some(d) => serde_json::json!(d),
                            None => serde_json::Value::Null,
                        };
                    }
                    found = true;
                    break;
                }
            }
            if !found {
                return Err(if en { "task not found" } else { "tarea no encontrada" }.to_string());
            }
            super::save_json("tasks", &tasks);
            Ok(if en { "Task updated." } else { "Tarea actualizada." }.to_string())
        }

        "task_delete" => {
            let args = &tool_call.function.arguments;
            let idx = super::arg_u64(args, "index").map(|n| n as usize);
            let title = super::arg_str(args, "title");
            let completed_only = super::arg_bool(args, "completed_only", false);
            let no_filter = idx.is_none() && title.is_empty();

            let tasks = super::load_json_array("tasks");
            let before = tasks.len();
            let kept: Vec<serde_json::Value> = tasks
                .into_iter()
                .enumerate()
                .filter(|(i, t)| {
                    let t_title = t.get("t").and_then(|v| v.as_str()).unwrap_or("");
                    let done = t.get("done").and_then(|v| v.as_bool()).unwrap_or(false);
                    let matches = if no_filter {
                        done
                    } else {
                        (idx == Some(*i)
                            || (!title.is_empty()
                                && t_title.to_lowercase().contains(&title.to_lowercase())))
                            && (!completed_only || done)
                    };
                    !matches
                })
                .map(|(_, t)| t)
                .collect();

            let removed = before - kept.len();
            if removed == 0 {
                return Err(if en {
                    "no matching task to delete"
                } else {
                    "no encontré ninguna tarea que borrar"
                }.to_string());
            }
            super::save_json("tasks", &kept);
            Ok(if en {
                format!("Deleted {} task(s).", removed)
            } else {
                format!("Borradas {} tarea(s).", removed)
            })
        }

        "task_clear_done" => {
            let tasks = super::load_json_array("tasks");
            let before = tasks.len();
            let kept: Vec<serde_json::Value> = tasks
                .into_iter()
                .filter(|t| !t.get("done").and_then(|v| v.as_bool()).unwrap_or(false))
                .collect();
            let removed = before - kept.len();
            super::save_json("tasks", &kept);
            Ok(if en {
                format!("Cleared {} completed task(s).", removed)
            } else {
                format!("Borradas {} tareas completadas.", removed)
            })
        }

        "event_add" => {
            let args = &tool_call.function.arguments;
            let title = super::arg_str(args, "title");
            let start_raw = super::arg_str(args, "start");
            let end_raw = super::arg_str(args, "end");

            if title.is_empty() || start_raw.is_empty() {
                return Err(if en {
                    "event title and start time required"
                } else {
                    "falta el título y la hora de inicio"
                }.to_string());
            }

            let start = super::normalize_datetime(&start_raw).ok_or_else(|| {
                if en { "invalid start time".to_string() } else { "la hora de inicio no es válida".to_string() }
            })?;
            let end = if end_raw.is_empty() { None } else { super::normalize_datetime(&end_raw) };

            let mut events = super::load_json_array("local_events");
            let id = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            events.push(serde_json::json!({
                "id": id,
                "title": title,
                "start": start,
                "end": end,
                "all_day": super::arg_bool(args, "all_day", false),
                "kind": "evento"
            }));
            super::save_json("local_events", &events);

            Ok(if en {
                format!("Event saved: {}", title)
            } else {
                format!("Evento guardado: {}", title)
            })
        }

        "event_list" => {
            let events = super::load_json_array("local_events");
            let now = chrono::Local::now();
            let all = super::arg_bool(&tool_call.function.arguments, "all", false);
            let upcoming: Vec<String> = events
                .iter()
                .filter_map(|e| {
                    let start = e.get("start").and_then(|v| v.as_str())?;
                    let dt = super::parse_datetime(start)?;
                    if !all && dt < now { return None; }
                    let title = e.get("title").and_then(|v| v.as_str()).unwrap_or("");
                    Some(format!("{}: {}", dt.format("%d/%m %H:%M"), title))
                })
                .take(10)
                .collect();

            if upcoming.is_empty() {
                Ok(if en { "No upcoming events." } else { "Sin próximos eventos." }.to_string())
            } else {
                Ok(if en { format!("Upcoming events: {}", upcoming.join("; ")) } else { format!("Próximos eventos: {}", upcoming.join("; ")) })
            }
        }

        "event_delete" => {
            let title = super::arg_str(&tool_call.function.arguments, "title");
            if title.is_empty() {
                return Err(if en { "event title required" } else { "falta el título del evento" }.to_string());
            }

            let events = super::load_json_array("local_events");
            let before = events.len();
            let kept: Vec<serde_json::Value> = events
                .into_iter()
                .filter(|e| {
                    let t = e.get("title").and_then(|v| v.as_str()).unwrap_or("");
                    !t.to_lowercase().contains(&title.to_lowercase())
                })
                .collect();

            if kept.len() == before {
                return Err(if en { "event not found" } else { "evento no encontrado" }.to_string());
            }
            super::save_json("local_events", &kept);
            Ok(if en {
                format!("Deleted event: {}", title)
            } else {
                format!("Evento borrado: {}", title)
            })
        }

        "event_update" => {
            let args = &tool_call.function.arguments;
            let title = super::arg_str(args, "title");
            let new_title = super::arg_str(args, "new_title");
            let start = super::arg_str(args, "start");
            let end = super::arg_str(args, "end");

            if title.is_empty() {
                return Err(if en { "event title required" } else { "falta el título del evento" }.to_string());
            }

            let mut events = super::load_json_array("local_events");
            let mut found = false;
            for e in events.iter_mut() {
                let t = e.get("title").and_then(|v| v.as_str()).unwrap_or("");
                if t.to_lowercase().contains(&title.to_lowercase()) {
                    if !new_title.is_empty() {
                        e["title"] = serde_json::json!(new_title);
                    }
                    if !start.is_empty() {
                        if let Some(normalized) = super::normalize_datetime(&start) {
                            e["start"] = serde_json::json!(normalized);
                        }
                    }
                    if !end.is_empty() {
                        if let Some(normalized) = super::normalize_datetime(&end) {
                            e["end"] = serde_json::json!(normalized);
                        }
                    }
                    found = true;
                    break;
                }
            }
            if !found {
                return Err(if en { "event not found" } else { "evento no encontrado" }.to_string());
            }
            super::save_json("local_events", &events);
            Ok(if en { "Event updated." } else { "Evento actualizado." }.to_string())
        }

        "note_write" => {
            let args = &tool_call.function.arguments;
            let text = args.get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            if text.is_empty() {
                return Err(if en { "note text required" } else { "falta el texto de la nota" }.to_string());
            }

            let current: String = super::load("notes", String::new());
            let next = if current.trim().is_empty() {
                text
            } else {
                format!("{}\n{}", current, text)
            };
            super::save("notes", &next);

            Ok(if en { "Note saved." } else { "Nota guardada." }.to_string())
        }

        "note_read" => {
            let notes: String = super::load("notes", String::new());
            if notes.trim().is_empty() {
                Ok(if en { "No notes yet." } else { "Aún no hay notas." }.to_string())
            } else {
                Ok(notes)
            }
        }

        "app_open" => {
            let name = tool_call.function.arguments.get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if name.is_empty() {
                return Err(if en { "app name required" } else { "falta el nombre de la app" }.to_string());
            }
            Ok(if en { format!("Opening {}.", name) } else { format!("Abriendo {}.", name) })
        }

        "url_open" => {
            let url = super::arg_str(&tool_call.function.arguments, "url");
            if !(url.starts_with("https://") || url.starts_with("http://")) {
                return Err(if en { "invalid url" } else { "url no válida" }.to_string());
            }
            Ok(if en { format!("Opening {} in the browser.", url) } else { format!("Abriendo {} en el navegador.", url) })
        }


        "ui_click" => {
            let name = super::arg_str(&tool_call.function.arguments, "name");
            if name.is_empty() {
                return Err(if en { "control name required" } else { "falta el nombre del control" }.to_string());
            }
            // Acciones destructivas: sin confirmacion explicita del usuario
            // no se pulsa; Wen pregunta y vuelve a llamar con confirmed=true.
            let confirmed = tool_call.function.arguments.get("confirmed")
                .and_then(|v| v.as_bool()).unwrap_or(false);
            let lower = name.to_lowercase();
            const DESTRUCTIVE: &[&str] = &[
                "eliminar", "borrar", "delete", "remove", "descartar", "discard",
                "no guardar", "don't save", "vaciar", "formatear", "format",
            ];
            if !confirmed && DESTRUCTIVE.iter().any(|d| lower.contains(d)) {
                return Ok(if en {
                    format!("«{}» is destructive. Ask the user to confirm before clicking it; if they confirm, call ui_click again with confirmed=true.", name)
                } else {
                    format!("«{}» es destructivo. Pide confirmacion al usuario antes de pulsarlo; si confirma, vuelve a llamar a ui_click con confirmed=true.", name)
                });
            }
            match crate::apps::ui_click_by_name(&name) {
                Ok(clicked) => Ok(if en {
                    format!("Clicked {}.", clicked)
                } else {
                    format!("Pulsado {}.", clicked)
                }),
                Err(e) => Ok(if en {
                    format!("I could not click {}: {}", name, e)
                } else {
                    format!("No pude pulsar {}: {}", name, e)
                }),
            }
        }


        "file_create" => {
            let name = super::arg_str(&tool_call.function.arguments, "name");
            let content = super::arg_str(&tool_call.function.arguments, "content");
            let safe: String = name.chars().filter(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ')).collect();
            if safe.trim().is_empty() {
                return Err(if en { "file name required" } else { "falta el nombre del archivo" }.to_string());
            }
            let desktop = std::env::var("USERPROFILE").map(|p| std::path::PathBuf::from(p).join("Desktop")).unwrap_or_default();
            match std::fs::write(desktop.join(safe.trim()), &content) {
                Ok(()) => Ok(if en { format!("Created {} on the Desktop.", safe.trim()) } else { format!("Creado {} en el Escritorio.", safe.trim()) }),
                Err(e) => Ok(if en { format!("I could not create the file: {}", e) } else { format!("No pude crear el archivo: {}", e) }),
            }
        }


        "file_open" => {
            let name = super::arg_str(&tool_call.function.arguments, "name");
            let safe: String = name.chars().filter(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ')).collect();
            let desktop = std::env::var("USERPROFILE").map(|p| std::path::PathBuf::from(p).join("Desktop")).unwrap_or_default();
            let path = desktop.join(safe.trim());
            if !path.exists() {
                Ok(if en { format!("I cannot find {} on the Desktop.", safe.trim()) } else { format!("No encuentro {} en el Escritorio.", safe.trim()) })
            } else {
                let mut cmd = std::process::Command::new("cmd");
                cmd.args(["/C", "start", "", &path.to_string_lossy()]);
                crate::quiet::hidden(&mut cmd).spawn().map_err(|e| e.to_string())?;
                Ok(if en { format!("Opening {}.", safe.trim()) } else { format!("Abriendo {}.", safe.trim()) })
            }
        }


        "file_modify" => {
            let name = super::arg_str(&tool_call.function.arguments, "name");
            let content = super::arg_str(&tool_call.function.arguments, "content");
            let mode = super::arg_str(&tool_call.function.arguments, "mode");
            let safe: String = name.chars().filter(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ')).collect();
            let desktop = std::env::var("USERPROFILE").map(|p| std::path::PathBuf::from(p).join("Desktop")).unwrap_or_default();
            let path = desktop.join(safe.trim());
            if !path.exists() {
                Ok(if en { format!("I cannot find {} on the Desktop.", safe.trim()) } else { format!("No encuentro {} en el Escritorio.", safe.trim()) })
            } else if mode == "replace" {
                match std::fs::write(&path, &content) {
                    Ok(()) => Ok(if en { format!("Updated {}.", safe.trim()) } else { format!("Modificado {}.", safe.trim()) }),
                    Err(e) => Ok(format!("{}", e)),
                }
            } else {
                use std::io::Write;
                match std::fs::OpenOptions::new().append(true).open(&path) {
                    Ok(mut f) => {
                        let _ = writeln!(f, "{}", content);
                        Ok(if en { format!("Added to {}.", safe.trim()) } else { format!("Anadido a {}.", safe.trim()) })
                    }
                    Err(e) => Ok(format!("{}", e)),
                }
            }
        }

        "file_delete" => {
            let name = super::arg_str(&tool_call.function.arguments, "name");
            let safe: String = name.chars().filter(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ')).collect();
            let desktop = std::env::var("USERPROFILE").map(|p| std::path::PathBuf::from(p).join("Desktop")).unwrap_or_default();
            let path = desktop.join(safe.trim());
            if !path.exists() {
                Ok(if en { format!("I cannot find {} on the Desktop.", safe.trim()) } else { format!("No encuentro {} en el Escritorio.", safe.trim()) })
            } else {
                match crate::apps::recycle_file(&path) {
                    Ok(()) => Ok(if en { format!("Moved {} to the recycle bin.", safe.trim()) } else { format!("Movido {} a la papelera.", safe.trim()) }),
                    Err(e) => Ok(format!("{}", e)),
                }
            }
        }


        "ui_type" => {
            let text = super::arg_str(&tool_call.function.arguments, "text");
            match crate::apps::ui_type_text(&text) {
                Ok(()) => Ok(if en { "Typed.".into() } else { "Escrito.".into() }),
                Err(e) => Ok(e),
            }
        }
        "ui_key" => {
            let key = super::arg_str(&tool_call.function.arguments, "key");
            match crate::apps::ui_press_key(&key) {
                Ok(()) => Ok(if en { format!("Pressed {}.", key) } else { format!("Pulsado {}.", key) }),
                Err(e) => Ok(e),
            }
        }
        "window_focus" => {
            let title = super::arg_str(&tool_call.function.arguments, "title");
            match crate::apps::window_focus_by_title(&title) {
                Ok(t) => Ok(if en { format!("Brought {} to the front.", t) } else { format!("Traida al frente: {}.", t) }),
                Err(e) => Ok(e),
            }
        }
        "file_list" => {
            let desktop = std::env::var("USERPROFILE").map(|p| std::path::PathBuf::from(p).join("Desktop")).unwrap_or_default();
            match std::fs::read_dir(&desktop) {
                Ok(entries) => {
                    let names: Vec<String> = entries.flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect();
                    Ok(if en { format!("Desktop files: {}", names.join(", ")) } else { format!("Archivos del Escritorio: {}", names.join(", ")) })
                }
                Err(e) => Ok(format!("{}", e)),
            }
        }
        "file_read" => {
            let name = super::arg_str(&tool_call.function.arguments, "name");
            let safe: String = name.chars().filter(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ')).collect();
            let desktop = std::env::var("USERPROFILE").map(|p| std::path::PathBuf::from(p).join("Desktop")).unwrap_or_default();
            match std::fs::read_to_string(desktop.join(safe.trim())) {
                Ok(content) => Ok(content.chars().take(2000).collect()),
                Err(_) => Ok(if en { format!("I cannot read {} on the Desktop.", safe.trim()) } else { format!("No puedo leer {} en el Escritorio.", safe.trim()) }),
            }
        }


        "screen_read" => {
            match crate::apps::screen_read() {
                Ok(info) => Ok(info),
                Err(e) => Ok(e),
            }
        }


        "window_close" => {
            let title = super::arg_str(&tool_call.function.arguments, "title");
            match crate::apps::window_close_by_title(&title) {
                Ok(t) => Ok(if en { format!("Closed {}.", t) } else { format!("Cerrado {}.", t) }),
                Err(e) => Ok(e),
            }
        }

        "media_control" => {
            let action = tool_call.function.arguments.get("action")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            if !matches!(action.as_str(), "play" | "pause" | "next" | "prev" | "play_pause") {
                return Err(if en { "invalid media action" } else { "acción de multimedia no válida" }.to_string());
            }
            Ok(if en { format!("Media control: {}.", action) } else { format!("Control multimedia: {}.", action) })
        }

        "weather_now" => {
            let city = super::arg_str(&tool_call.function.arguments, "city");
            if city.is_empty() {
                return Err(if en { "city required" } else { "falta la ciudad" }.to_string());
            }

            // Petición real a Open-Meteo. Si la ciudad no existe, se lo decimos
            // al modelo para que pregunte; nunca inventamos otra ciudad.
            match get_weather(&city).await {
                Ok(w) => Ok(format_weather(&w, lang)),
                Err(e) => {
                    if e.contains("no encontrada") || e.contains("not found") {
                        Ok(if lang == "en" {
                            format!("I could not find the city «{}».", city)
                        } else {
                            format!("No encontré la ciudad «{}».", city)
                        })
                    } else {
                        Err(if en { format!("Error fetching the weather: {}", e) } else { format!("Error obteniendo el clima: {}", e) })
                    }
                }
            }
        }

        "screen_see" => {
            match crate::screen::capture_screen() {
                Ok(cap) => Ok(serde_json::json!({
                    "width": cap.width,
                    "height": cap.height,
                    "data_url": cap.data_url
                }).to_string()),
                Err(e) => Err(if en {
                    format!("Error capturing screen: {}", e)
                } else {
                    format!("Error capturando pantalla: {}", e)
                }),
            }
        }

        "screen_guide" => {
            let x = tool_call.function.arguments.get("x").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            let y = tool_call.function.arguments.get("y").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            let label = super::arg_str(&tool_call.function.arguments, "label");
            let lbl = if label.is_empty() { None } else { Some(label) };
            match crate::screen::show_screen_guide_global(x, y, lbl) {
                Ok(()) => Ok(if en {
                    format!("Showing visual guide at ({}, {}).", x, y)
                } else {
                    format!("Mostrando guía visual en ({}, {}).", x, y)
                }),
                Err(e) => Err(e),
            }
        }

        "system_stats" => {
            let s = crate::system_stats::get_system_stats();
            Ok(format!(
                "CPU: {}%, RAM: {}%, GPU: {}%",
                s.cpu.round() as i32,
                s.ram.round() as i32,
                s.gpus.first().map(|g| g.usage.round() as i32).unwrap_or(0)
            ))
        }

        "memory" => {
            let action = tool_call.function.arguments.get("action")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_lowercase();
            let text = tool_call.function.arguments.get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            let mut state = super::load_state();

            match action.as_str() {
                "remember" => {
                    if text.is_empty() {
                        return Err(if en { "text required" } else { "falta el texto" }.to_string());
                    }
                    if state.facts.len() >= 20 {
                        state.facts.remove(0);
                    }
                    state.facts.push(text.clone());
                    save_state(&state);
                    Ok(if en { format!("I will remember that: {}", text) } else { format!("Lo recordaré: {}", text) }.to_string())
                }
                "forget" => {
                    if text.eq_ignore_ascii_case("all") || text.is_empty() {
                        state = WenState::default();
                    } else {
                        state.facts.retain(|f| !f.to_lowercase().contains(&text.to_lowercase()));
                        if state.name.to_lowercase().contains(&text.to_lowercase()) {
                            state.name.clear();
                        }
                    }
                    save_state(&state);
                    Ok(if en { "Forgotten." } else { "Lo he olvidado." }.to_string())
                }
                _ => Err(if en { "invalid memory action" } else { "acción de memoria no válida" }.to_string())
            }
        }

        "setting_set" => {
            let key = tool_call.function.arguments.get("key")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let value = tool_call.function.arguments.get("value")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            if key.is_empty() || value.is_empty() {
                return Err(if en { "setting key and value required" } else { "faltan clave y valor del ajuste" }.to_string());
            }
            // Notificar confirmación pendiente
            Ok(format!("CONFIRM:{}:{}", key, value))
        }

        "semantic_search" => {
            let query = super::arg_str(&tool_call.function.arguments, "query");

            if query.is_empty() {
                return Err(if en { "query required" } else { "falta la consulta" }.to_string());
            }

            // Buscar en memoria semántica
            match crate::embeddings::search_semantic_memory(query, 10) {
                Ok(results) => {
                    let mut output = if en { "Found:" } else { "Encontré:" }.to_string();
                    for r in results.iter().take(3) {
                        let text = r.get("text").and_then(|v| v.as_str()).unwrap_or("");
                        if !text.is_empty() {
                            output.push_str(&format!("\n- {}", text));
                        }
                    }
                    Ok(output)
                }
                Err(e) => Err(e)
            }
        }

        "semantic_forget" => {
            let pattern = tool_call.function.arguments.get("pattern")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            if pattern.is_empty() {
                return Err(if en { "pattern required" } else { "falta el patrón" }.to_string());
            }

            // Para olvidar, primero buscamos y luego borramos
            match crate::embeddings::search_semantic_memory(pattern, 10) {
                Ok(results) => {
                    for r in results {
                        if let Some(id) = r.get("id").and_then(|v| v.as_str()) {
                            let _ = crate::embeddings::forget_semantic_fact(id.to_string());
                        }
                    }
                    Ok(if en { "Forgotten." } else { "Lo he olvidado." }.to_string())
                }
                Err(e) => Err(e)
            }
        }

        "semantic_recall" => {
            let query = super::arg_str(&tool_call.function.arguments, "query");

            if query.is_empty() {
                return Err(if en { "query required" } else { "falta la consulta" }.to_string());
            }

            // Recuperar información relevante
            match crate::embeddings::search_semantic_memory(query.to_string(), 0) {
                Ok(results) => {
                    if results.is_empty() {
                        Ok(if en { "I don't have relevant information." } else { "No tengo información relevante." }.to_string())
                    } else {
                        let first = results.first();
                        Ok(first.and_then(|r| r.get("text").and_then(|v| v.as_str())).unwrap_or("").to_string())
                    }
                }
                Err(e) => Err(e)
            }
        }

        _ => Err(format!("unknown tool: {}", tool_call.function.name))
    }
}

// ────────────────────────────────────────────────────────────────────────────────
// CHAT CON EL PROVEEDOR DE IA
// ────────────────────────────────────────────────────────────────────────────────

async fn call_api(
    client: &reqwest::Client,
    url: &str,
    cfg: &crate::AiConfig,
    messages: &[serde_json::Value],
    tools: &[serde_json::Value],
    use_tools: bool,
) -> Result<serde_json::Value, String> {
    // Limpiar reasoning_content y reasoning de TODOS los mensajes (algunos proveedores no lo soportan)
    let clean_messages: Vec<serde_json::Value> = messages.iter().map(|m| {
        let mut cm = m.clone();
        cm["reasoning"] = serde_json::Value::Null;
        cm["reasoning_content"] = serde_json::Value::Null;
        cm
    }).collect();

    let mut body = serde_json::json!({
        "model": cfg.model,
        "messages": clean_messages,
        "temperature": 0.3,
        "max_tokens": 400,
    });

    if cfg.base_url.contains("localhost") || cfg.base_url.contains("127.0.0.1") {
        body["think"] = serde_json::json!(false);
    }

    // Las herramientas se envían también a proveedores locales (Ollama).
    if use_tools {
        body["tools"] = serde_json::json!(tools);
        body["tool_choice"] = serde_json::json!("auto");
    }

    let mut request = client
        .post(url)
        .header("Content-Type", "application/json");

    if !cfg.api_key.trim().is_empty() {
        request = request.header("Authorization", format!("Bearer {}", cfg.api_key.trim()));
    }

    let response = request.json(&body).send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let raw = response.text().await.unwrap_or_default();

    if !status.is_success() {
        return Err(format!("API {}: {}", status, raw.chars().take(200).collect::<String>()));
    }

    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

// ────────────────────────────────────────────────────────────────────────────────
// PUNTO DE ENTRADA PRINCIPAL
// ────────────────────────────────────────────────────────────────────────────────

/// Si la URL apunta a Ollama, devuelve su endpoint nativo /api/chat. El endpoint
/// compatible con OpenAI ignora contexto, límite de respuesta y el modo sin
/// razonamiento; el nativo los respeta y gasta menos CPU.
fn ollama_chat_url(base: &str) -> Option<String> {
    let b = base.trim().trim_end_matches('/');
    let lower = b.to_lowercase();
    // Cualquier Ollama local vale, use el puerto que use. También se acepta
    // 11434 en otro equipo de la red. Nada de un puerto o modelo fijos.
    let looks_local = lower.contains("localhost")
        || lower.contains("127.0.0.1")
        || lower.contains("[::1]");
    if !looks_local && !lower.contains(":11434") {
        return None;
    }
    // Puede llegar la raíz, la raíz + /v1 o la URL completa de chat; en los
    // tres casos hay que quedarse con la raíz antes de añadir /api/chat.
    let root = b
        .trim_end_matches("/chat/completions")
        .trim_end_matches("/v1")
        .trim_end_matches('/');
    Some(format!("{}/api/chat", root))
}

/// Hilos del proceso: Ollama usa la mitad de los núcleos lógicos por defecto
/// (8 de 16 en este equipo), que ya deja margen al sistema. Para bajarlo más,
/// el único ajuste que funciona en esta versión es OLLAMA_NUM_THREADS.
async fn call_ollama_chat(
    client: &reqwest::Client,
    native_url: &str,
    cfg: &crate::AiConfig,
    messages: &[serde_json::Value],
    tools: &[serde_json::Value],
    use_tools: bool,
) -> Result<serde_json::Value, String> {
    let clean_messages: Vec<serde_json::Value> = messages
        .iter()
        .map(|m| {
            let mut cm = m.clone();
            cm["reasoning"] = serde_json::Value::Null;
            cm["reasoning_content"] = serde_json::Value::Null;
            cm
        })
        .collect();

    let mut body = serde_json::json!({
        "model": cfg.model,
        "messages": clean_messages,
        "stream": false,
        "keep_alive": "30m",
        "options": {
            "num_ctx": 4096,
            "num_predict": 160,
            "temperature": 0.3
        }
    });

    // Qwen3 razona por defecto y gasta CPU en pensamientos que no se muestran.
    if cfg.model.to_lowercase().contains("qwen3") {
        body["think"] = serde_json::json!(false);
    }
    if use_tools {
        body["tools"] = serde_json::json!(tools);
    }

    let response = client
        .post(native_url)
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = response.status();
    let raw = response.text().await.unwrap_or_default();

    if !status.is_success() {
        return Err(format!("API {}: {}", status, raw.chars().take(200).collect::<String>()));
    }

    let parsed: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    if std::env::var("BARRA_DEBUG_PROMPT").is_ok() {
        println!(
            "[ollama] herramientas={} prompt={} tokens, respuesta={} tokens, evaluado={:.1}s, carga={:.1}s",
            tools.len(),
            parsed.get("prompt_eval_count").and_then(|v| v.as_u64()).unwrap_or(0),
            parsed.get("eval_count").and_then(|v| v.as_u64()).unwrap_or(0),
            parsed.get("eval_duration").and_then(|v| v.as_u64()).unwrap_or(0) as f64 / 1e9,
            parsed.get("load_duration").and_then(|v| v.as_u64()).unwrap_or(0) as f64 / 1e9,
        );
        println!(
            "[ollama] lectura de prompt={:.1}s",
            parsed.get("prompt_eval_duration").and_then(|v| v.as_u64()).unwrap_or(0) as f64 / 1e9
        );
    }
    let message = parsed
        .get("message")
        .cloned()
        .ok_or_else(|| "respuesta de Ollama sin mensaje".to_string())?;

    // Se normaliza a la forma de OpenAI para reutilizar el resto del agente.
    Ok(serde_json::json!({ "choices": [{ "message": message }] }))
}

/// Envía la petición al endpoint adecuado: Ollama nativo cuando se puede y la
/// API compatible con OpenAI en el resto de casos.
async fn call_model(
    client: &reqwest::Client,
    url: &str,
    cfg: &crate::AiConfig,
    messages: &[serde_json::Value],
    tools: &[serde_json::Value],
    use_tools: bool,
) -> Result<serde_json::Value, String> {
    if let Some(native) = ollama_chat_url(url) {
        match call_ollama_chat(client, &native, cfg, messages, tools, use_tools).await {
            Ok(v) => Ok(v),
            Err(e) if e.contains("404") => {
                call_api(client, url, cfg, messages, tools, use_tools).await
            }
            Err(e) => Err(e),
        }
    } else {
        call_api(client, url, cfg, messages, tools, use_tools).await
    }
}

/// Detecta el rechazo de la API por enviar herramientas (modelo o servidor sin
/// soporte). Solo entonces se reintenta sin herramientas.
fn looks_like_tool_error(err: &str) -> bool {
    let e = err.to_lowercase();
    e.contains("does not support tool")
        || e.contains("tools are not supported")
        || e.contains("tool_calls")
        || (e.contains("400") && e.contains("tool"))
}

/// Limpia la respuesta del modelo: algunos modelos gratuitos sueltan
/// caracteres invisibles de ancho cero y rachas de puntuacion que se
/// ven como basura en la burbuja y suenan peor al leerlos en voz alta.
fn sanitize_answer(s: &str) -> String {
    // Algunos modelos (gpt-oss) sueltan su razonamiento en el contenido:
    // bloques <think>...</think> o canales harmony. Nunca debe leerse
    // en voz alta ni mostrarse; solo queda la respuesta final.
    let mut cleaned = s.to_string();
    for (open, close) in [("<think>", "</think>"), ("<thinking>", "</thinking>"), ("<reasoning>", "</reasoning>"), ("<analysis>", "</analysis>"), ("<reflection>", "</reflection>"), ("<scratchpad>", "</scratchpad>"), ("<cot>", "</cot>")] {
        while let Some(start) = cleaned.find(open) {
            match cleaned[start..].find(close) {
                Some(end) => {
                    let end = start + end + close.len();
                    cleaned.replace_range(start..end, " ");
                }
                None => {
                    cleaned.truncate(start);
                    break;
                }
            }
        }
    }
    if let Some(pos) = cleaned.rfind("<|channel|>final") {
        if let Some(msg) = cleaned[pos..].find("<|message|>") {
            cleaned = cleaned[pos + msg + "<|message|>".len()..].to_string();
        }
    }
    for marker in ["<|channel|>analysis", "<|channel|>commentary", "<|message|>", "<|end|>", "<|start|>", "<|return|>"] {
        cleaned = cleaned.replace(marker, " ");
    }
    let s = cleaned.as_str();
    let mut out = String::with_capacity(s.len());
    let mut last_was_space = false;
    let mut punct_run = 0usize;
    for c in s.chars() {
        if matches!(c, '\u{200b}' | '\u{200c}' | '\u{200d}' | '\u{feff}' | '\u{00ad}') {
            continue;
        }
        if c.is_whitespace() {
            if !last_was_space && !out.is_empty() {
                out.push(' ');
            }
            last_was_space = true;
            continue;
        }
        last_was_space = false;
        if matches!(c, '.' | '…' | '!' | '¡' | '?' | '¿') {
            punct_run += 1;
            if punct_run > 3 {
                continue;
            }
        } else {
            punct_run = 0;
        }
        out.push(c);
    }
    out.trim().trim_end_matches(|c| c == '…' || c == ' ').to_string()
}

/// Detecta un monólogo interno colado en el contenido: algunos modelos
/// de razonamiento piensan «en voz alta» dentro de `content` (sin
/// etiquetas <think>) y, si se corta a mitad, eso llega como respuesta
/// y se leería en voz alta tal cual. Los modelos piensan casi siempre
/// en inglés aunque la conversación sea en español, por eso las marcas
/// se buscan en inglés.
fn leaked_reasoning(text: &str) -> bool {
    let t = text.to_lowercase();
    const MARKERS: &[&str] = &[
        "the user wants",
        "the user is asking",
        "the user needs",
        "let me re-read",
        "let me think",
        "i should try",
        "i could try",
        "i need to figure",
        "wait, let me",
        "i'll try a different",
        "i should consider",
    ];
    MARKERS.iter().filter(|m| t.contains(**m)).count() >= 2
}

fn clean_phrase(s: &str) -> String {
    s.trim_matches(|c: char| {
        !c.is_alphanumeric() && c != ' ' && c != 'á' && c != 'é' && c != 'í'
            && c != 'ó' && c != 'ú' && c != 'ñ'
    })
    .trim()
    .to_string()
}

/// Petición de acción clara (imperativo). Sirve para no aceptar un "ya lo he
/// hecho" del modelo cuando no ha llamado a ninguna herramienta.
fn asks_for_action(text: &str) -> bool {
    let lower = text.to_lowercase();
    const VERBS: &[&str] = &[
        "añade", "anade", "agrega", "crea", "borra", "elimina", "quita", "marca",
        "completa", "actualiza", "cambia", "modifica", "mueve", "apunta", "anota",
        "abre", "lanza", "ejecuta", "reproduce", "pausa", "sube", "baja", "recuerda",
        "olvida", "programa", "agenda", "pon", "guarda", "add", "create", "delete",
        "remove", "mark", "clear", "update", "open", "launch", "play", "pause",
        "remember", "forget", "schedule", "save",
    ];
    VERBS.iter().any(|v| lower.contains(v))
}

/// Pregunta de datos de clima. Sin obligar a consultar, un modelo pequeño
/// a veces contesta de memoria o con el clima de otra ciudad del contexto
/// (dijo 21 grados en Madrid una noche de diciembre a 10).
fn asks_weather_data(text: &str) -> bool {
    let lower = text.to_lowercase();
    [
        "tiempo", "clima", "lluvia", "temperatura", "grados", "humedad", "viento",
        "máxima", "maxima", "mínima", "minima", "weather", "rain", "humidity", "wind",
        "forecast",
    ].iter().any(|k| lower.contains(k))
}

fn is_known_tool(name: &str) -> bool {
    build_tool_schemas("es")
        .iter()
        .any(|t| t["function"]["name"].as_str() == Some(name))
}

/// Algunos modelos pequeños no devuelven `tool_calls` y escriben la llamada
/// como texto JSON. Se acepta solo si todo el mensaje es ese objeto y el
/// nombre es una herramienta real: una respuesta normal nunca se interpreta.
fn parse_text_tool_call(content: &str) -> Option<serde_json::Value> {
    let mut text = content.trim();
    if let Some(rest) = text.strip_prefix("```json").or_else(|| text.strip_prefix("```")) {
        text = rest.trim();
    }
    if let Some(rest) = text.strip_suffix("```") {
        text = rest.trim();
    }
    if !text.starts_with('{') || !text.ends_with('}') || text.len() > 1000 {
        return None;
    }
    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    let function = value.get("function").cloned().unwrap_or_else(|| value.clone());
    let name = function.get("name").and_then(|n| n.as_str())?;
    if !is_known_tool(name) {
        return None;
    }
    let args = function
        .get("arguments")
        .or_else(|| function.get("parameters"))
        .cloned()
        .unwrap_or_else(|| serde_json::json!({}));
    Some(serde_json::json!({
        "id": format!("text_call_{}", name),
        "type": "function",
        "function": { "name": name, "arguments": args }
    }))
}

/// Respuestas que no necesitan modelo ni API. Se comprueban antes de exigir
/// configuración, y nunca interceptan una petición real: solo coincidencias
/// completas, no "empieza por".
fn local_reply(text: &str, lang: &str) -> Option<String> {
    let en = lang == "en";
    let lower = text.trim().to_lowercase();
    let clean = clean_phrase(&lower);

    if lower.len() < 30 {
        // «Hola Wen» también es solo un saludo: sin esto pasaba al
        // modelo y contestaba con el clima del contexto.
        let sin_nombre = clean
            .strip_suffix(" wen")
            .or_else(|| clean.strip_prefix("wen "))
            .unwrap_or(&clean);
        let is_greeting = [
            "hola", "ola", "buenas", "buenos dias", "buenos días",
            "buen dia", "buen día", "hey", "hi", "hello",
            "qué tal", "que tal", "cómo estás", "como estas",
            "how are you", "whats up", "what's up",
        ].iter().any(|g| sin_nombre == *g);
        if is_greeting {
            return Some(if en { "Hi there! What can I do for you?" } else { "¡Hola! ¿En qué te ayudo?" }.into());
        }
    }

    let asks_time = [
        "qué hora es", "que hora es", "qué horas son", "que horas son",
        "dime la hora", "la hora", "what time is it", "what's the time",
        "whats the time", "what is the time",
    ].iter().any(|p| clean == *p);
    let asks_date = [
        "qué día es hoy", "que dia es hoy", "qué fecha es hoy", "que fecha es hoy",
        "dime la fecha", "what day is it", "what's the date", "what is the date",
        "whats the date",
    ].iter().any(|p| clean == *p);

    if !asks_time && !asks_date {
        return None;
    }
    let now = chrono::Local::now();
    let time = now.format("%H:%M").to_string();
    let date = now.format("%d/%m/%Y").to_string();
    Some(if asks_time && asks_date {
        if en { format!("It is {} on {}.", time, date) } else { format!("Son las {} del {}.", time, date) }
    } else if asks_time {
        if en { format!("It is {}.", time) } else { format!("Son las {}.", time) }
    } else if en {
        format!("Today is {}.", date)
    } else {
        format!("Hoy es {}.", date)
    })
}

/// Calienta el modelo de Ollama en segundo plano: se llama al pulsar el
/// micro, para que la carga ocurra mientras el usuario habla y Whisper
/// transcribe, no cuando ya espera la respuesta. Sin prompt, Ollama solo
/// carga el modelo en memoria y respeta el keep_alive.
pub async fn warmup() {
    let cfg = crate::load_ai_config();
    let Some(native_url) = ollama_chat_url(cfg.base_url.trim()) else { return };
    let root = native_url.trim_end_matches("/api/chat");
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(3))
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
    let _ = client
        .post(format!("{root}/api/generate"))
        .header("Content-Type", "application/json")
        .json(&serde_json::json!({ "model": cfg.model, "keep_alive": "30m" }))
        .send()
        .await;
}

pub async fn run(text: &str, lang: &str, city: &str, extra_context: &str) -> WenResult {
    let cfg = crate::load_ai_config();
    let en = lang == "en";

    // Saludo, hora y fecha se responden sin modelo ni API.
    if let Some(answer) = local_reply(text, lang) {
        return WenResult { text: answer, tools: vec![], actions: vec![], source: "local".into() };
    }

    if (cfg.api_key.trim().is_empty() && !is_local_ai_url(cfg.base_url.trim())) || cfg.base_url.trim().is_empty() {
        let msg = if en {
            "I'd love to help, but I need an AI model configured. You can add one in Settings."
        } else {
            "Me encantaría ayudarte, pero necesito un modelo de IA. Puedes añadirlo en Ajustes."
        };
        return WenResult {
            text: msg.into(),
            tools: vec![],
            actions: vec![],
            source: "error".into()
        };
    }

    let url = format!("{}/chat/completions", cfg.base_url.trim().trim_end_matches('/'));
    // Tiempo límite: un proveedor colgado no debe dejar a Wen pensando sin fin.
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(180))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    // Contexto local
    let now = chrono::Local::now();
    let tasks = super::load_json_array("tasks");
    let pending: Vec<String> = tasks.iter()
        .filter(|t| !t.get("done").and_then(|v| v.as_bool()).unwrap_or(false))
        .map(|t| t.get("t").and_then(|v| v.as_str()).unwrap_or("").to_string())
        .filter(|s| !s.is_empty())
        .take(5)
        .collect();
    let events = super::load_json_array("local_events");
    let upcoming: Vec<String> = events.iter().filter_map(|e| {
        let start = e.get("start").and_then(|v| v.as_str())?;
        let dt = super::parse_datetime(start)?;
        if dt < now { return None; }
        let title = e.get("title").and_then(|v| v.as_str()).unwrap_or("");
        Some(format!("{}: {}", dt.format("%d/%m %H:%M"), title))
    }).take(3).collect();
    let state = super::load_state();
    let facts = state.facts.iter().take(5).cloned().collect::<Vec<_>>().join("; ");
    let pending_str = if pending.is_empty() {
        if lang == "en" { "none" } else { "ninguna" }
    } else {
        &pending.join(", ")
    };
    let upcoming_str = if upcoming.is_empty() {
        if lang == "en" { "none" } else { "ninguno" }
    } else {
        &upcoming.join("; ")
    };

    let context = if lang == "en" {
        format!(
            "Local time: {} ({}).\nPending tasks: {}.\nUpcoming events: {}.\nCity: {}.\nRemembered: {}.",
            now.format("%H:%M"),
            now.format("%d/%m/%Y"),
            pending_str,
            upcoming_str,
            if city.is_empty() { "unknown" } else { city },
            if facts.is_empty() { "nothing" } else { &facts }
        )
    } else {
        format!(
            "Hora local: {} ({}).\nTareas pendientes: {}.\nPróximos eventos: {}.\nCiudad: {}.\nRecuerda: {}.",
            now.format("%H:%M"),
            now.format("%d/%m/%Y"),
            pending_str,
            upcoming_str,
            if city.is_empty() { "desconocida" } else { city },
            if facts.is_empty() { "nada" } else { &facts }
        )
    };

    // Contexto de módulos que solo la interfaz conoce (GitHub, Pomodoro,
    // cuotas IA, eventos iCal, clima actual): va con el contexto local.
    let context = match extra_context.trim() {
        "" => context,
        extra => format!("{}\n{}", context, extra),
    };
    // Si pregunta por la pantalla, leerla AHORA y meterla en el contexto:
    // el modelo tendia a repetir la respuesta anterior sin llamar a la
    // herramienta. La lectura fresca manda sobre el historial.
    let context = {
        let lower = text.to_lowercase();
        if ["pantalla", "screen", "ves", "mirando", "ventana abierta"].iter().any(|k| lower.contains(k)) {
            match crate::apps::screen_read() {
                Ok(info) => format!("{}\nPantalla ahora mismo (lectura fresca; es la UNICA fuente sobre la pantalla: ignora el modulo de musica y respuestas anteriores para describirla): {}", context, info),
                Err(_) => context,
            }
        } else {
            context
        }
    };

    // El contexto va en el prompt de sistema, no pegado al mensaje del
    // usuario: un modelo pequeño lo obedece mucho mejor ahí (al final del
    // mensaje lo leía mal y agradecía a medias o negaba datos que sí tenía).
    let system_prompt = build_system_prompt(lang, &context);
    let all_tools = build_tool_schemas(lang);
    let mut tools_schema = select_tools(text, &all_tools);
    let topic_matched = !tools_schema.is_empty() && tools_schema.len() < all_tools.len();

    // Las herramientas también se envían a proveedores locales: Ollama las
    // soporta en /v1/chat/completions y son imprescindibles para escribir datos.
    // Si un modelo o servidor no las acepta, se reintenta una vez sin ellas.
    let mut use_tools = !tools_schema.is_empty();
    let mut retried_without_tools = false;
    let mut retried_with_all_tools = false;
    let mut forced_action = false;
    let mut reasoning_retried = false;

    // Cargar historial y añadir nuevo mensaje
    let mut messages: Vec<serde_json::Value> = load_chat_history();
    messages.insert(0, serde_json::json!({ "role": "system", "content": system_prompt }));
    add_user_message(&mut messages, text);

    let mut tool_names: Vec<String> = Vec::new();
    let mut actions: Vec<WenAction> = Vec::new();
    let mut answer = String::new();

    // Loop: hasta respuesta final o error
    for _turn in 0..5 {
        let parsed = match call_model(&client, &url, &cfg, &messages, &tools_schema, use_tools).await {
            Ok(v) => v,
            Err(e) => {
                // Proveedor sin soporte de herramientas: reintentar sin ellas.
                if use_tools && !retried_without_tools && looks_like_tool_error(&e) {
                    use_tools = false;
                    retried_without_tools = true;
                    continue;
                }
                // Guardar historial intermitente por si reintenta
                save_chat_history(&messages);
                return WenResult {
                    text: if lang == "en" {
                        format!("Could not reach assistant: {}", e)
                    } else {
                        format!("No pude conectar: {}", e)
                    },
                    tools: tool_names,
                    actions,
                    source: "error".into()
                };
            }
        };

        let choice = &parsed["choices"][0];
        let msg = choice["message"].clone();

        // Tool calls
        let mut calls = msg["tool_calls"].as_array().cloned().unwrap_or_default();
        // Modelos que escriben la llamada como texto en vez de tool_calls.
        if calls.is_empty() {
            if let Some(call) = parse_text_tool_call(msg["content"].as_str().unwrap_or("")) {
                calls.push(call);
            }
        }
        if !calls.is_empty() {
            let mut results: Vec<serde_json::Value> = Vec::new();

            for c in calls {
                let call_id = c.get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&format!("call_{}", std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_nanos())
                        .unwrap_or(0)))
                    .to_string();

                let name = c["function"]["name"].as_str().unwrap_or("").to_string();
                // OpenAI manda los argumentos como texto JSON; Ollama nativo
                // los manda ya como objeto.
                let args_str = match &c["function"]["arguments"] {
                    serde_json::Value::String(s) => serde_json::from_str::<serde_json::Value>(s)
                        .unwrap_or_else(|_| serde_json::json!({})),
                    v @ serde_json::Value::Object(_) => v.clone(),
                    _ => serde_json::json!({}),
                };

                if name.is_empty() { continue; }

                let tool_call = ToolCallInfo {
                    id: call_id.clone(),
                    function: super::ToolFunction {
                        name: name.clone(),
                        arguments: args_str,
                    },
                };

                let dup_url = name == "url_open" && actions.iter().any(|a| {
                    a.name == "url_open" && a.args.get("url") == tool_call.function.arguments.get("url")
                });

                tool_names.push(name.clone());
                actions.push(WenAction {
                    name: name.clone(),
                    args: tool_call.function.arguments.clone()
                });

                let result = if dup_url {
                    "URL ya abierta en este turno.".to_string()
                } else {
                    match super::execute_tool(&tool_call, lang).await {
                        Ok(r) => r,
                        Err(e) => format!("Error executing {}: {}", name, e),
                    }
                };

                let mut tool_content = result;
                if name == "screen_see" {
                    if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&tool_content) {
                        if let Some(url) = parsed.get("data_url").and_then(|v| v.as_str()) {
                            let w = parsed.get("width").and_then(|v| v.as_i64()).unwrap_or(0);
                            let h = parsed.get("height").and_then(|v| v.as_i64()).unwrap_or(0);
                            tool_content = format!(
                                "SCREEN_IMAGE_ATTACHED:{}x{}|{}",
                                w, h, url
                            );
                        }
                    }
                }

                results.push(serde_json::json!({
                    "tool_call_id": call_id,
                    "role": "tool",
                    "name": name,
                    "tool_name": name,
                    "content": tool_content
                }));
            }

            // Manejo de modelos de razonamiento - limpiar reasoning_content
        // Nemotron y otros modelos devuelven 'reasoning_content' que la API OpenAI no soporta
        let mut clean_msg = msg.clone();
        clean_msg["reasoning"] = serde_json::Value::Null;
        clean_msg["reasoning_content"] = serde_json::Value::Null;

        messages.push(clean_msg);
            // Red de seguridad: si el tema elegido dejó fuera la colección
            // correcta, la herramienta responde «no encontrado/a». Se
            // reintenta una sola vez con todas las herramientas antes de
            // decirle al usuario que no existe.
            let not_found = results.iter().any(|r| {
                let c = r["content"].as_str().unwrap_or("").to_lowercase();
                c.contains("no encontrad")
                    || c.contains("not found")
                    || c.contains("no existe")
                    || c.contains("ninguna tarea")
                    || c.contains("ningún evento")
                    || c.contains("ningun evento")
            });
            let mut screen_images: Vec<String> = Vec::new();
            for r in &mut results {
                if let Some(c) = r.get("content").and_then(|v| v.as_str()).map(|s| s.to_string()) {
                    if let Some(rest) = c.strip_prefix("SCREEN_IMAGE_ATTACHED:") {
                        if let Some((dims, url)) = rest.split_once('|') {
                            screen_images.push(url.to_string());
                            r["content"] = serde_json::Value::String(format!(
                                "Captura de pantalla tomada ({}). Analiza la imagen adjunta.",
                                dims
                            ));
                        }
                    }
                }
            }
            messages.extend(results);
            for url in screen_images {
                messages.push(serde_json::json!({
                    "role": "user",
                    "content": [
                        { "type": "text", "text": "Captura de pantalla actual:" },
                        { "type": "image_url", "image_url": { "url": url } }
                    ]
                }));
            }
            if topic_matched && not_found && !retried_with_all_tools {
                retried_with_all_tools = true;
                tools_schema = all_tools.clone();
                messages.push(serde_json::json!({
                    "role": "user",
                    "content": if en {
                        "Not found there. Now you have every tool: look in tasks and in events before saying it does not exist."
                    } else {
                        "No se encontró ahí. Ahora tienes todas las herramientas: búscalo en tareas y en eventos antes de decir que no existe."
                    }
                }));
            }
            continue;
        }

        // Respuesta final
        let mut content = msg["content"].as_str().unwrap_or("").trim().to_string();
        let mut finish_reason = choice["finish_reason"]
            .as_str()
            .unwrap_or("")
            .to_string();

        // El razonamiento (reasoning/reasoning_content) nunca es la
        // respuesta: no se muestra ni se lee en voz alta en ningun modelo.
        // Si el contenido viene vacio, se reintenta abajo.

        // Mensaje vacío de nuevo intento con más tokens
        if content.is_empty() {
            // Usar call_api que ya limpia reasoning_content
            let parsed = match call_model(&client, &url, &cfg, &messages, &tools_schema, use_tools).await {
                Ok(v) => v,
                Err(_) => {
                    save_chat_history(&messages);
                    return WenResult {
                        text: if lang == "en" {
                            "Could not reach assistant on retry"
                        } else {
                            "No pude conectar al reintentar"
                        }.into(),
                        tools: tool_names,
                        actions,
                        source: "error".into()
                    };
                }
            };
            content = parsed["choices"][0]["message"]["content"].as_str().unwrap_or("").trim().to_string();
            finish_reason = parsed["choices"][0]["finish_reason"]
                .as_str()
                .unwrap_or("")
                .to_string();
        }

        if content.is_empty() {
            save_chat_history(&messages);
            return WenResult {
                text: if lang == "en" {
                    "I couldn't produce an answer. Try asking differently."
                } else {
                    "No pude generar una respuesta. Prueba con otra pregunta."
                }.into(),
                tools: tool_names,
                actions,
                source: "error".into()
            };
        }

        // Si la respuesta viene cortada por el límite de tokens o es el
        // razonamiento interno del modelo («The user wants me… I should
        // try…»), no se lee en voz alta: se reintenta una vez pidiendo
        // respuesta directa. El monólogo no entra en el historial, para
        // no cebar la misma conducta en el siguiente turno.
        if !reasoning_retried && (finish_reason == "length" || leaked_reasoning(&content)) {
            reasoning_retried = true;
            messages.push(serde_json::json!({
                "role": "user",
                "content": if en {
                    "Your previous reply was cut off or was your internal reasoning, not an answer. Reply now directly to the user, briefly, without explaining your process."
                } else {
                    "Tu respuesta anterior se cortó o era tu razonamiento interno, no una respuesta. Responde ahora directamente al usuario, breve y sin explicar tu proceso."
                }
            }));
            continue;
        }
        if leaked_reasoning(&content) {
            answer = if en {
                "Sorry, I got tangled up. Please ask me again."
            } else {
                "Perdón, me he liado. ¿Me lo repites?"
            }
            .into();
            break;
        }

        // Un modelo pequeño a veces contesta "hecho" sin llamar a ninguna
        // herramienta. Se le exige una vez que la use de verdad.
        if topic_matched && tool_names.is_empty() && !forced_action
            && (asks_for_action(text) || asks_weather_data(text)) {
            forced_action = true;
            messages.push(serde_json::json!({ "role": "assistant", "content": content }));
            messages.push(serde_json::json!({
                "role": "user",
                "content": if asks_weather_data(text) {
                    if en {
                        "You have not checked the weather. Call weather_now with the city asked about and answer only from its result; never use temperatures from memory or from another city."
                    } else {
                        "No has consultado el clima. Llama a weather_now con la ciudad preguntada y responde solo con su resultado; nunca uses temperaturas de memoria ni de otra ciudad."
                    }
                } else if en {
                    "You have not used any tool. Perform the action with the right tool; never claim it is done without calling it."
                } else {
                    "No has usado ninguna herramienta. Ejecuta la acción con la herramienta adecuada; no afirmes que está hecha sin llamarla."
                }
            }));
            continue;
        }

        answer = sanitize_answer(&content);
        break;
    }

    // Guardar respuesta en historial
    add_assistant_message(&mut messages, &answer, None);
    save_chat_history(&messages);

    WenResult {
        text: answer,
        tools: tool_names,
        actions,
        source: "api".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_tool_call_is_accepted_only_when_it_is_the_whole_message() {
        let call = parse_text_tool_call(
            r#"{"name":"task_add","arguments":{"t":"comprar pan"}}"#,
        )
        .expect("debería aceptar la llamada como texto");
        assert_eq!(call["function"]["name"], "task_add");
        assert_eq!(call["function"]["arguments"]["t"], "comprar pan");

        assert!(
            parse_text_tool_call(r#"Claro, usa {"name":"task_add","arguments":{}}"#).is_none(),
            "una respuesta con prosa no es una llamada"
        );
        assert!(
            parse_text_tool_call(r#"{"name":"inventada","arguments":{}}"#).is_none(),
            "solo se aceptan herramientas reales"
        );
    }

    #[test]
    fn leaked_reasoning_detects_internal_monologue_but_not_answers() {
        let monologue = "The user wants me to open the folder. I should try a different approach. Wait, let me re-read the instructions";
        assert!(leaked_reasoning(monologue));
        assert!(!leaked_reasoning("Claro, te abro la carpeta Muse en el escritorio."));
        assert!(!leaked_reasoning("I can open that folder for you now."));
    }

    #[test]
    fn stored_context_is_stripped_from_history() {
        // Formato antiguo: contexto pegado al mensaje guardado.
        let stored = format!(
            "¿cuál fue el último push?{}GitHub (70ngas): push hoy]",
            CONTEXT_MARKER
        );
        assert_eq!(strip_context_suffix(&stored), "¿cuál fue el último push?");
        assert_eq!(strip_context_suffix("sin contexto"), "sin contexto");
    }

    #[test]
    fn history_respects_the_char_budget() {
        let mut history: Vec<serde_json::Value> = Vec::new();
        for i in 0..12 {
            history.push(serde_json::json!({ "role": "user", "content": "a".repeat(2000) }));
            history.push(serde_json::json!({ "role": "assistant", "content": "b".repeat(2000) }));
            assert!(i < 12);
        }
        trim_history(&mut history);
        let total: usize = history
            .iter()
            .filter_map(|m| m.get("content").and_then(|c| c.as_str()))
            .map(|s| s.chars().count())
            .sum();
        assert!(total <= HISTORY_CHAR_BUDGET, "historial de {} caracteres", total);
        assert_eq!(
            history.first().and_then(|m| m.get("role")).and_then(|r| r.as_str()),
            Some("user"),
            "el historial debe empezar por el usuario"
        );
    }

    #[test]
    fn only_tools_of_the_topic_are_sent() {
        let all = build_tool_schemas("es");
        let names = |tools: Vec<serde_json::Value>| -> Vec<String> {
            tools
                .iter()
                .map(|t| t["function"]["name"].as_str().unwrap_or("").to_string())
                .collect()
        };

        let tasks = names(select_tools("borra las tareas finalizadas", &all));
        assert!(tasks.contains(&"task_clear_done".to_string()));
        assert!(!tasks.contains(&"weather_now".to_string()));
        // Con colección explícita no se pagan herramientas de eventos.
        assert!(!tasks.contains(&"event_update".to_string()));
        assert!(tasks.len() < all.len());

        // «Cita» es el título, no la colección: renombrar sin decir dónde
        // está da herramientas de tareas y de eventos a la vez.
        let renamed = names(select_tools(
            "Cambia el nombre de la cita médica por limpieza facial",
            &all,
        ));
        assert!(renamed.contains(&"task_update".to_string()));
        assert!(renamed.contains(&"event_update".to_string()));
        assert!(!renamed.contains(&"weather_now".to_string()));

        let weather = names(select_tools("¿qué tiempo hace en Madrid?", &all));
        assert!(weather.contains(&"weather_now".to_string()));
        assert!(!weather.contains(&"task_add".to_string()));

        // Sin tema claro se envían todas: nunca se deja al modelo sin opciones.
        assert_eq!(select_tools("cuéntame algo curioso", &all).len(), all.len());
    }

    #[test]
    fn weather_answer_is_complete() {
        // El fallo que vio el usuario: Wen solo daba temperatura y nubes y
        // luego decía que no tenía más datos.
        let w = serde_json::json!({
            "city": "Madrid", "temp": 10.1, "code": 0, "max": 13.5, "min": 0.8,
            "humidity": 72, "wind": 3.4, "rain_prob": 0
        });
        let text = format_weather(&w, "es");
        assert!(text.contains("10 grados"), "{}", text);
        assert!(text.contains("máxima de 14 grados"), "{}", text);
        assert!(text.contains("mínima de 1 grados"), "{}", text);
        assert!(text.contains("humedad del 72 por ciento"), "{}", text);
        assert!(text.contains("viento de 3 kilómetros por hora"), "{}", text);
        assert!(text.contains("probabilidad de lluvia del 0 por ciento"), "{}", text);
        let data = serde_json::json!({
            "current": { "time": "2026-12-12T18:30", "weather_code": 0 },
            "hourly": {
                "time": ["2026-12-12T17:00", "2026-12-12T18:00", "2026-12-12T19:00", "2026-12-13T20:00"],
                "precipitation_probability": [90, 10, 40, 5]
            }
        });
        assert_eq!(rain_probability(&data), 40);
    }

    #[test]
    fn weather_questions_require_the_tool() {
        assert!(asks_weather_data("¿qué tiempo hace en Madrid?"));
        assert!(asks_weather_data("¿y la humedad?"));
        assert!(!asks_weather_data("hola Wen"));
    }

    #[test]
    fn wen_identity_is_minimal_and_honest() {
        assert!(WEN_IDENTITY_ES.contains("Tu nombre es Wen"));
        assert!(WEN_IDENTITY_ES.contains("Soy Wen, la asistente de Barra"));
        assert!(WEN_IDENTITY_ES.contains("no una persona"));
        assert!(WEN_IDENTITY_ES.contains("nunca lo llames por un nombre inventado"));
        assert!(WEN_IDENTITY_EN.contains("Your name is Wen"));
    }

    #[test]
    fn english_schemas_have_no_spanish_descriptions() {
        let text = serde_json::to_string(&build_tool_schemas("en")).unwrap();
        for leak in ["Crea una", "Título", "Borra", "clima completo", "Guarda", "Busca información"] {
            assert!(!text.contains(leak), "descripcion sin traducir: {}", leak);
        }
        assert!(text.contains("Get the full weather"));
    }

    #[test]
    fn tool_schemas_are_valid() {
        let t = build_tool_schemas("es");
        assert!(!t.is_empty());
        assert_eq!(t[0]["type"], "function");
        assert!(t[0]["function"]["name"].as_str().unwrap().starts_with("task"));
    }

    #[test]
    fn tool_names_are_consistent() {
        let t = build_tool_schemas("es");
        let names: Vec<&str> = t.iter().map(|s| s["function"]["name"].as_str().unwrap()).collect();
        assert!(names.contains(&"task_add"));
        assert!(names.contains(&"task_list"));
        assert!(names.contains(&"task_delete"));
        assert!(names.contains(&"task_clear_done"));
        assert!(names.contains(&"event_add"));
        assert!(names.contains(&"event_delete"));
        assert!(names.contains(&"event_update"));
        assert!(names.contains(&"weather_now"));
    }

    #[test]
    fn tool_schemas_do_not_require_unknown_fields() {
        for schema in build_tool_schemas("es") {
            let params = &schema["function"]["parameters"];
            if let Some(required) = params["required"].as_array() {
                let props = params["properties"].as_object();
                for key in required {
                    let key = key.as_str().unwrap_or("");
                    assert!(
                        props.map(|p| p.contains_key(key)).unwrap_or(false),
                        "{} requiere un campo que no existe: {}",
                        schema["function"]["name"],
                        key
                    );
                }
            }
        }
    }

    #[test]
    fn args_are_coerced_from_strings() {
        let args = serde_json::json!({ "all": "true", "index": "2", "title": 3 });
        assert!(super::super::arg_bool(&args, "all", false));
        assert_eq!(super::super::arg_u64(&args, "index"), Some(2));
        assert_eq!(super::super::arg_str(&args, "title"), "3");
        assert!(!super::super::arg_bool(&args, "missing", false));
    }

    #[test]
    fn datetimes_are_normalized_to_rfc3339() {
        let naive = super::super::normalize_datetime("2026-12-12T10:30:00").unwrap();
        assert!(chrono::DateTime::parse_from_rfc3339(&naive).is_ok());
        assert!(super::super::normalize_datetime("no es una fecha").is_none());
    }

    #[test]
    #[ignore]
    fn live_local_ollama_handles_tasks_end_to_end() {
        // Verificación real con un servidor local, sin fijar proveedor ni
        // modelo en el código. Se ejecuta a mano:
        //   $env:BARRA_TEST_AI_URL="http://localhost:11434/v1"
        //   $env:BARRA_TEST_AI_MODEL="<modelo instalado>"
        //   cargo test live_local_ollama -- --ignored --test-threads=1
        let (Ok(base_url), Ok(model)) = (
            std::env::var("BARRA_TEST_AI_URL"),
            std::env::var("BARRA_TEST_AI_MODEL"),
        ) else {
            return;
        };
        let tmp = std::env::temp_dir().join("barra-live-agent-test");
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("barra").join("agent")).unwrap();
        std::env::set_var("APPDATA", &tmp);
        let cfg = serde_json::json!({
            "api_key": "",
            "base_url": base_url,
            "model": model
        });
        std::fs::write(tmp.join("barra").join("ai.json"), cfg.to_string()).unwrap();

        let t0 = std::time::Instant::now();
        let added = tauri::async_runtime::block_on(run("Añade la tarea: comprar pan", "es", "", ""));
        println!("[tiempo] crear tarea: {:.1}s", t0.elapsed().as_secs_f64());
        assert_eq!(added.source, "api", "respuesta del agente: {}", added.text);

        let tasks = super::super::load_json_array("tasks");
        assert!(
            tasks.iter().any(|t| t.get("t").and_then(|v| v.as_str()) == Some("comprar pan")),
            "no se creó la tarea. Respuesta: {}",
            added.text
        );

        // Marcarla como hecha y borrarla con el mismo lenguaje que usa el usuario.
        let t1 = std::time::Instant::now();
        let done = tauri::async_runtime::block_on(run("marca comprar pan como hecha", "es", "", ""));
        println!("[tiempo] marcar hecha: {:.1}s", t1.elapsed().as_secs_f64());
        assert_eq!(done.source, "api", "respuesta del agente: {}", done.text);
        let t2 = std::time::Instant::now();
        let cleared = tauri::async_runtime::block_on(run("borra las tareas finalizadas", "es", "", ""));
        println!("[tiempo] borrar finalizadas: {:.1}s", t2.elapsed().as_secs_f64());
        assert_eq!(cleared.source, "api", "respuesta del agente: {}", cleared.text);

        let tasks = super::super::load_json_array("tasks");
        assert!(
            !tasks.iter().any(|t| t.get("t").and_then(|v| v.as_str()) == Some("comprar pan")),
            "la tarea completada sigue ahí. Respuesta: {}",
            cleared.text
        );

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    #[ignore]
    fn live_local_ollama_renames_task_mentioned_as_cita() {
        // Caso real: una tarea llamada «cita médica» se renombra sin decir
        // que es una tarea. Antes el modelo solo recibía herramientas de
        // eventos y respondía que no existía.
        let (Ok(base_url), Ok(model)) = (
            std::env::var("BARRA_TEST_AI_URL"),
            std::env::var("BARRA_TEST_AI_MODEL"),
        ) else {
            return;
        };
        let tmp = std::env::temp_dir().join("barra-live-rename-test");
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("barra").join("agent")).unwrap();
        std::env::set_var("APPDATA", &tmp);
        let cfg = serde_json::json!({ "api_key": "", "base_url": base_url, "model": model });
        std::fs::write(tmp.join("barra").join("ai.json"), cfg.to_string()).unwrap();

        let t0 = std::time::Instant::now();
        let added = tauri::async_runtime::block_on(run("Añade la tarea: cita médica", "es", "", ""));
        println!("[tiempo] crear: {:.1}s -> {}", t0.elapsed().as_secs_f64(), added.text);
        assert_eq!(added.source, "api");

        let t1 = std::time::Instant::now();
        let renamed = tauri::async_runtime::block_on(run(
            "Cambia el nombre de la cita médica por limpieza facial",
            "es",
            "",
            "",
        ));
        println!("[tiempo] renombrar: {:.1}s -> {}", t1.elapsed().as_secs_f64(), renamed.text);
        assert_eq!(renamed.source, "api", "respuesta: {}", renamed.text);
        assert!(
            renamed.tools.iter().any(|t| t == "task_update"),
            "debió usar task_update y usó: {:?} ({})",
            renamed.tools,
            renamed.text
        );
        let tasks = super::super::load_json_array("tasks");
        assert!(
            tasks.iter().any(|t| t.get("t").and_then(|v| v.as_str()) == Some("limpieza facial")),
            "no se renombró. Respuesta: {}",
            renamed.text
        );
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn ollama_detection_is_port_neutral() {
        assert_eq!(
            ollama_chat_url("http://localhost:1234/v1").as_deref(),
            Some("http://localhost:1234/api/chat")
        );
        assert_eq!(
            ollama_chat_url("http://192.168.1.50:11434/v1").as_deref(),
            Some("http://192.168.1.50:11434/api/chat")
        );
        assert!(ollama_chat_url("https://api.openai.com/v1").is_none());
        // La URL que arma el agente incluye /chat/completions; también debe
        // resolver a la raíz de Ollama.
        assert_eq!(
            ollama_chat_url("http://localhost:11434/v1/chat/completions").as_deref(),
            Some("http://localhost:11434/api/chat")
        );
        assert_eq!(
            ollama_chat_url("http://localhost:11434/chat/completions").as_deref(),
            Some("http://localhost:11434/api/chat")
        );
    }

    #[test]
    fn tool_schemas_fit_a_small_context() {
        let bytes = serde_json::to_string(&build_tool_schemas("es")).unwrap().len();
        println!("herramientas: {} bytes (~{} tokens)", bytes, bytes / 4);
        assert!(bytes < 14000, "el esquema de herramientas es demasiado grande: {} bytes", bytes);
    }

    #[test]
    fn history_starts_at_a_user_message() {
        let mut history = vec![
            serde_json::json!({ "role": "tool", "content": "huérfano" }),
            serde_json::json!({ "role": "assistant", "content": "hola" }),
            serde_json::json!({ "role": "user", "content": "pregunta" }),
            serde_json::json!({ "role": "assistant", "content": "respuesta" }),
        ];
        trim_history(&mut history);
        assert_eq!(history.len(), 2);
        assert_eq!(history[0]["role"], "user");
    }

    #[test]
    fn greeting_answers_locally_without_api() {
        let reply = local_reply("hola", "es").unwrap();
        assert!(reply.contains("Hola"));
    }

    #[test]
    fn a_greeting_with_a_request_is_not_intercepted() {
        assert!(local_reply("hola, borra las tareas hechas", "es").is_none());
    }

    #[test]
    fn time_question_answers_locally() {
        let reply = local_reply("¿Qué hora es?", "es").unwrap();
        assert!(reply.contains("Son las"));
    }
}
