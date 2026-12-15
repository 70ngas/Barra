import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

export function useAiLimits(enabled = true) {
  const [limits, setLimits] = useState(null);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const h = setInterval(() => setRefresh(r => r + 1), 5 * 60 * 1000);
    return () => clearInterval(h);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    invoke('get_ai_limits')
      .then(data => {
        if (alive) {
          setLimits(data);
          setError(null);
        }
      })
      .catch(e => {
        if (alive) {
          setLimits(null);
          setError(e?.message || String(e));
        }
      });
    return () => {
      alive = false;
    };
  }, [refresh, enabled]);

  return { limits, error };
}
