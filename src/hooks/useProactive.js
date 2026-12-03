import { useEffect, useRef } from 'react';
import { load, save, notifyNow } from '../utils/helpers';
import { proactiveNotices } from '../utils/proactive.js';

const KEY = 'proactive_state';

const defaults = {
  lastDaily: '',
  lastNoDate: '',
  lastLimits: ''
};

/**
 * Motor de avisos proactivos. Lee el estado de la app y emite recordatorios
 * una vez por periodo, guardando la memoria en localStorage.
 */
export function useProactive({ now, tasks, events, aiLimits, enabled = true, lang = 'es' }) {
  const stateRef = useRef(load(KEY, defaults));
  const en = lang === 'en';

  useEffect(() => {
    save(KEY, stateRef.current);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const { state, notices } = proactiveNotices({
      now, tasks, events, aiLimits, state: stateRef.current, lang
    });
    stateRef.current = state;
    if (!notices.length) return;
    notices.forEach(n => notifyNow(n.title, n.body));
    save(KEY, state);
  }, [now, tasks, events, aiLimits, enabled, en]);
}
