import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

export function useSystemStats(intervalMs = 3000, enabled = true) {
  const [stats, setStats] = useState({ cpu: 0, ram: 0, ram_used_gb: 0, ram_total_gb: 0, gpus: [] });

  useEffect(() => {
    if (!enabled) return;
    const loadStats = () => invoke('get_system_stats').then(setStats).catch(() => {});
    loadStats();
    const h = setInterval(loadStats, intervalMs);
    return () => clearInterval(h);
  }, [intervalMs, enabled]);

  return stats;
}
