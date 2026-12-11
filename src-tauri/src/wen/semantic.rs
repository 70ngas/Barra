//! Integración de memoria semántica con Wen
//!
//! Provee funciones para recuperar hechos relevantes usando búsqueda semántica.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SemanticFact {
    pub id: String,
    pub text: String,
    pub category: String,
    pub confidence: f32,
}

/// Recupera hechos relevantes de la memoria semántica basados en una consulta
pub fn recall_semantic_context(query: &str, context_type: &str) -> Vec<String> {
    // Buscar hechos relevantes
    let results = crate::embeddings::search_semantic_memory(query.to_string(), 10)
        .now_or_never();

    match results {
        Ok(facts) => {
            facts.iter()
                .filter_map(|r| {
                    let text = r.get("text").and_then(|v| v.as_str())?;
                    let cat = r.get("category").and_then(|v| v.as_str()).unwrap_or("");
                    if context_type.is_empty() || cat == context_type || cat.is_empty() {
                        Some(text.to_string())
                    } else {
                        None
                    }
                })
                .take(3)
                .collect()
        }
        Err(_) => Vec::new(),
    }
}

/// Extrae y almacena hechos importantes del contexto del usuario
pub fn extract_key_facts(
    user_input: &str,
    context: &str,
    response: &str
) -> Vec<String> {
    let mut facts = Vec::new();

    // Patrones simples para extraer hechos relevantes
    let patterns: [(&str, &str); 4] = [
        (r"me\s+gusta\s+(.+?)(?:[,.]|$)", "preference"),
        (r"llamo\s+(?:\w+\s+)?(\w+)(?:[,.]|$)", "name"),
        (r"tengo\s+(.+?)(?:[,.]|$)", "state"),
        (r"mi\s+(\w+)\s+(.+?)(?:[,.]|$)", "possession"),
    ];

    for (pattern, category) in patterns {
        if let Ok(re) = regex::Regex::new(pattern) {
            if let Some(caps) = re.captures(user_input) {
                if let Some(fact) = caps.get(1) {
                    facts.push(format!("{}|{}", category, fact.as_str()));
                }
            }
        }
    }

    // Almacenar hechos usando el comando síncrono
    for fact in facts {
        let parts: Vec<&str> = fact.split('|').collect();
        if parts.len() == 2 {
            let _ = crate::embeddings::store_semantic_fact(
                format!("fact_{}", parts[0]),
                fact.clone()
            ).now_or_never();
        }
    }

    facts
}

/// Busca hechos específicos por tipo de contexto
pub fn search_by_category(category: &str, limit: usize) -> Vec<String> {
    // Esta función haría una búsqueda más específica
    let results = crate::embeddings::list_semantic_facts().now_or_never();

    match results {
        Ok(facts) => facts
            .iter()
            .filter_map(|f| {
                let cat = f.get("id").and_then(|v| v.as_str())?;
                cat.starts_with(&format!("{}_", category)) || cat.starts_with(category)
                    .then(|| f.get("text").and_then(|v| v.as_str()).unwrap_or("").to_string())
            })
            .take(limit)
            .collect(),
        Err(_) => Vec::new(),
    }
}