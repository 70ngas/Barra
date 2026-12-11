import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';

// Hook para interactuar con la memoria semántica de Wen
export function useSemanticMemory(lang = 'es') {
  const [memory, setMemory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const t = useCallback((es, en) => (lang === 'en' ? en : es), [lang]);

  // Cargar memoria semántica
  const loadMemory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const facts = await invoke('list_semantic_facts');
      setMemory(Array.isArray(facts) ? facts : []);
    } catch (e) {
      setError(t('Error cargando memoria semántica', 'Error loading semantic memory'));
      setMemory([]);
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    loadMemory();
  }, [loadMemory]);

  // Buscar en memoria semántica
  const search = useCallback(async (query, category = '', limit = 10) => {
    if (!query.trim()) return [];

    try {
      const results = await invoke('search_semantic_memory', {
        query,
        category
      });
      return Array.isArray(results) ? results : [];
    } catch (e) {
      return [];
    }
  }, []);

  // Almacenar un hecho semántico
  const remember = useCallback(async (text, id = null) => {
    const factId = id || `fact_${Date.now()}`;
    try {
      await invoke('store_semantic_fact', {
        id: factId,
        text
      });
      // Refrescar memoria local
      await loadMemory();
      return true;
    } catch (e) {
      return false;
    }
  }, [loadMemory]);

  // Olvidar un hecho
  const forget = useCallback(async (id) => {
    try {
      const result = await invoke('forget_semantic_fact', { id });
      if (result) {
        await loadMemory();
      }
      return result;
    } catch (e) {
      return false;
    }
  }, [loadMemory]);

  // Limpiar memoria
  const clear = useCallback(async () => {
    try {
      await invoke('clear_semantic_memory');
      setMemory([]);
      return true;
    } catch (e) {
      return false;
    }
  }, []);

  // Buscar y recordar automáticamente (usado por el agente)
  const recallForContext = useCallback(async (query) => {
    const results = await search(query);
    return results.slice(0, 3).map(r => r.text);
  }, [search]);

  return {
    memory,
    loading,
    error,
    loadMemory,
    search,
    remember,
    forget,
    clear,
    recallForContext
  };
}

// Hook especializado para contexto del asistente
export function useAssistantContext(lang = 'es') {
  const { recallForContext, search } = useSemanticMemory(lang);
  const [context, setContext] = useState('');

  useEffect(() => {
    const updateContext = async () => {
      // Buscar información relevante para el contexto actual
      const now = new Date().toISOString();
      const queries = [
        `usuario ${lang === 'en' ? 'name' : 'nombre'}`,
        `preferencia favorita`,
        `tarea importante`,
        `evento próximo`
      ];

      const memories = [];
      for (const q of queries) {
        const results = await search(q);
        memories.push(...results.map(r => r.text));
      }

      setContext(memories.join('. '));
    };

    updateContext();
  }, [lang, search]);

  return context;
}