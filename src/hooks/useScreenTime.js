import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { load, save, notifyNow } from '../utils/helpers';
import { addUsage, localDay } from '../utils/screenTime.js';

const KEY = 'screen_time';

/** Registra minutos en primer plano y avisa cada hora, solo en este equipo. */
export function useScreenTime(intervalMs = 30000, lang = 'es') {
  const [data, setData] = useState(() => load(KEY, { date: '', apps: {} }));
  const stateRef = useRef(data);

  useEffect(() => {
    stateRef.current = data;
    save(KEY, data);
  }, [data]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      let app = '';
      try { app = await invoke('get_foreground_app'); } catch { app = ''; }
      if (!alive || !app) return;
      const day = localDay();
      const next = addUsage(stateRef.current, app, Math.round(intervalMs / 1000), day);
      if (next.date !== stateRef.current.date) next.lastBreakHour = 0;
      else next.lastBreakHour = stateRef.current.lastBreakHour || 0;
      const total = Object.values(next.apps).reduce((sum, seconds) => sum + seconds, 0);
      const hour = Math.floor(total / 3600);
      if (hour > next.lastBreakHour && hour > 0) {
        next.lastBreakHour = hour;
        notifyNow(
          lang === 'en' ? 'Barra · screen time' : 'Barra · tiempo de pantalla',
          lang === 'en'
            ? `You have spent ${hour} hour(s) in front of the PC. Take a short break.`
            : `Llevas ${hour} hora(s) frente al equipo. Haz una pausa breve.`
        );
      }
      setData(next);
    };
    tick();
    const handle = setInterval(tick, intervalMs);
    return () => { alive = false; clearInterval(handle); };
  }, [intervalMs, lang]);

  return data;
}
