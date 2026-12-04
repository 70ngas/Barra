import { useCallback, useEffect, useRef, useState } from 'react';
import { load, save, notifyNow } from '../utils/helpers';
import { proactiveNotices } from '../utils/proactive.js';

const KEY = 'proactive_state';

const defaults = {
  lastDaily: '',
  lastNoDate: '',
  lastLimits: '',
  lastWeather: '',
  queue: []
};

/**
 * Motor de avisos proactivos. Lee el estado de la app y emite recordatorios
 * una vez por periodo, guardando la memoria en localStorage. En horas de
 * silencio los avisos se encolan y se entregan al terminar la franja.
 */
export function useProactive({
  now, tasks, events, aiLimits, weather, quiet, enabled = true, lang = 'es'
}) {
  const stateRef = useRef({ ...defaults, ...load(KEY, defaults) });
  const [queued, setQueued] = useState(() =>
    Array.isArray(stateRef.current.queue) ? stateRef.current.queue.length : 0
  );
  const en = lang === 'en';

  useEffect(() => {
    save(KEY, stateRef.current);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const { state, notices } = proactiveNotices({
      now, tasks, events, aiLimits, weather, quiet,
      state: stateRef.current, lang
    });
    stateRef.current = state;
    setQueued(Array.isArray(state.queue) ? state.queue.length : 0);
    if (!notices.length) return;
    notices.forEach(n => notifyNow(n.title, n.body));
    save(KEY, state);
  }, [now, tasks, events, aiLimits, weather, quiet?.enabled, quiet?.start, quiet?.end, enabled, en]);

  /** Entrega ahora los avisos retenidos (acción explícita de la persona). */
  const releaseQueued = useCallback(() => {
    const list = Array.isArray(stateRef.current.queue) ? stateRef.current.queue : [];
    if (!list.length) return;
    list.forEach(n => notifyNow(n.title, n.body));
    stateRef.current = { ...stateRef.current, queue: [] };
    setQueued(0);
    save(KEY, stateRef.current);
  }, []);

  return { queued, releaseQueued };
}
