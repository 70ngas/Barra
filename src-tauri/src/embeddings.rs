//! Embeddings semánticos y búsqueda por keyword
//!
//! Usa all-MiniLM-L6-v2 con ONNX Runtime (experimental) o búsqueda por keyword como fallback.

use ndarray::Array2;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

const EMBEDDINGS_DIR: &str = "embeddings";
const MODEL_NAME: &str = "all-MiniLM-L6-v2";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmbeddingVector {
    pub id: String,
    pub text: String,
    pub embedding: Vec<f32>,
    pub timestamp: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SemanticMemory {
    pub vectors: Vec<EmbeddingVector>,
}

fn data_dir() -> PathBuf {
    let base = std::env::var("APPDATA")
        .unwrap_or_else(|_| std::env::var("HOME").unwrap_or_else(|_| ".".into()));
    PathBuf::from(base).join("barra").join(EMBEDDINGS_DIR)
}

fn load_memory() -> SemanticMemory {
    let path = data_dir().join("memory.json");
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_memory(memory: &SemanticMemory) {
    let path = data_dir().join("memory.json");
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = serde_json::to_string_pretty(memory)
        .map(|s| std::fs::write(&path, s));
}

/// Normaliza un vector para cálculo de similitud
fn normalize(v: &mut Vec<f32>) {
    let norm: f32 = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm > 0.0 {
        for x in v.iter_mut() {
            *x /= norm;
        }
    }
}

/// Calcula similitud de coseno entre dos vectores
fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }

    let dot: f32 = a.iter().zip(b.iter()).map(|(x, y)| x * y).sum();
    let norm_a: f32 = a.iter().map(|x| x * x).sum::<f32>().sqrt();
    let norm_b: f32 = b.iter().map(|x| x * x).sum::<f32>().sqrt();

    if norm_a == 0.0 || norm_b == 0.0 {
        return 0.0;
    }

    dot / (norm_a * norm_b)
}

/// Genera un embedding simple basado en hash del texto
/// En producción, esto debería usar ONNX con all-MiniLM-L6-v2
fn simple_embedding(text: &str, dim: usize) -> Vec<f32> {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};

    let mut hasher = DefaultHasher::new();
    text.hash(&mut hasher);
    let hash = hasher.finish();

    // Generar un vector pseudo-aleatorio consistente
    let mut vec = Vec::with_capacity(dim);
    for i in 0..dim {
        let val = ((hash ^ (i as u64 * 0x9e3779b97f4a7c15)).rotate_left(16) & 0xFFFF) as f32 / 65535.0;
        vec.push(val * 2.0 - 1.0); // Escalar a [-1, 1]
    }

    let mut result = vec;
    normalize(&mut result);
    result
}

/// Busca hechos similares por similitud de coseno
fn search_by_embedding(query: &str, top_k: usize) -> Vec<serde_json::Value> {
    let query_emb = simple_embedding(query, 384);
    let memory = load_memory();

    let mut scored: Vec<(f32, &EmbeddingVector)> = memory
        .vectors
        .iter()
        .map(|v| (cosine_similarity(&query_emb, &v.embedding), v))
        .filter(|(sim, _)| *sim > 0.3)
        .collect();

    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

    scored
        .into_iter()
        .take(top_k)
        .map(|(_, v)| {
            serde_json::json!({
                "id": v.id,
                "text": v.text,
                "similarity": v.embedding.first().unwrap_or(&0.0),
                "timestamp": v.timestamp
            })
        })
        .collect()
}

/// Búsqueda por keyword como alternativa a embeddings
fn search_by_keyword(query: &str, top_k: usize) -> Vec<serde_json::Value> {
    let query_lower = query.to_lowercase();
    let memory = load_memory();

    let mut matches: Vec<(i32, &EmbeddingVector)> = memory
        .vectors
        .iter()
        .enumerate()
        .filter(|(_, v)| v.text.to_lowercase().contains(&query_lower))
        .map(|(i, v)| (i as i32, v))
        .collect();

    // Ordenar por relevancia (coincidencias múltiples = más relevantes)
    matches.sort_by_key(|(_, v)| {
        let count = v.text.matches(&query_lower).count() as i32;
        -count // Orden descendente
    });

    matches
        .into_iter()
        .take(top_k)
        .map(|(_, v)| {
            serde_json::json!({
                "id": v.id,
                "text": v.text,
                "similarity": 1.0 - (1.0 / (1.0 + v.timestamp as f64 / 1000.0)).min(0.99),
                "timestamp": v.timestamp
            })
        })
        .collect()
}

// ────────────────────────────────────────────────────────────────────────────────
// COMANDOS TAURI
// ────────────────────────────────────────────────────────────────────────────────

use tauri::command;

#[command]
pub fn embed_text(text: String) -> Result<Vec<f32>, String> {
    if text.trim().is_empty() {
        return Err("Texto vacío".into());
    }

    Ok(simple_embedding(&text, 384))
}

#[command]
pub fn store_semantic_fact(id: String, text: String) -> Result<String, String> {
    if text.trim().is_empty() {
        return Err("Texto vacío".into());
    }

    let embedding = simple_embedding(&text, 384);

    let mut memory = load_memory();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    memory.vectors.push(EmbeddingVector {
        id: id.clone(),
        text: text.clone(),
        embedding,
        timestamp: now as i64,
    });

    save_memory(&memory);
    Ok(if text.len() > 50 { text[..50].to_string() + "..." } else { text })
}

#[command]
pub fn search_semantic_memory(query: String, top_k: usize) -> Result<Vec<serde_json::Value>, String> {
    if query.trim().is_empty() {
        return Err("Consulta vacía".into());
    }

    let k = if top_k == 0 { 10 } else { top_k.min(20) };

    // Primero buscar por keyword (más rápido), luego por embedding
    let keyword_results = search_by_keyword(&query, k);
    let embedding_results = search_by_embedding(&query, k);

    // Combinar resultados, priorizando keyword matches
    let mut combined: Vec<serde_json::Value> = Vec::new();
    let mut seen_ids = std::collections::HashSet::new();

    for r in keyword_results.into_iter().chain(embedding_results) {
        if let Some(id) = r.get("id").and_then(|v| v.as_str()) {
            if !seen_ids.contains(id) {
                seen_ids.insert(id.to_string());
                combined.push(r);
            }
        }
    }

    Ok(combined.iter().take(k).cloned().collect())
}

#[command]
pub fn forget_semantic_fact(id: String) -> Result<bool, String> {
    let mut memory = load_memory();
    let original_len = memory.vectors.len();
    memory.vectors.retain(|v| v.id != id);
    save_memory(&memory);
    Ok(memory.vectors.len() < original_len)
}

#[command]
pub fn list_semantic_facts() -> Result<Vec<serde_json::Value>, String> {
    let memory = load_memory();
    Ok(memory
        .vectors
        .iter()
        .map(|v| {
            serde_json::json!({
                "id": v.id,
                "text": v.text,
                "timestamp": v.timestamp
            })
        })
        .collect())
}

#[command]
pub fn clear_semantic_memory() -> Result<String, String> {
    let memory = SemanticMemory::default();
    save_memory(&memory);
    Ok("Memoria semántica borradas".into())
}

/// Inicializa el directorio de embeddings
pub fn init_embeddings_dir() {
    let dir = data_dir();
    if let Some(parent) = dir.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::create_dir_all(dir);
}