import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';

export function useSystemStats(intervalMs = 1500) {
  const [stats, setStats] = useState({ cpu: 0, ram: 0, ram_used_gb: 0, ram_total_gb: 0, gpus: [] });

  useEffect(() => {
    const loadStats = () => invoke('get_system_stats').then(setStats).catch(() => {});
    loadStats();
    const h = setInterval(loadStats, intervalMs);
    return () => clearInterval(h);
  }, [intervalMs]);

  return stats;
}
