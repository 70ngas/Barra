import { useEffect, useRef } from 'react';
import { load, save, notifyNow } from '../utils/helpers';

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
export function useProactive({ now, tasks, events, aiLimits, enabled = true }) {
  const stateRef = useRef(load(KEY, defaults));

  useEffect(() => {
    save(KEY, stateRef.current);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const s = stateRef.current;
    const today = new Date(now).toISOString().slice(0, 10);

    // Resumen diario al iniciar el día (una vez)
    if (s.lastDaily !== today && now.getHours() >= 8) {
      s.lastDaily = today;
      const pend = tasks.filter(t => !t.done).length;
      const next = events?.[0];
      notifyNow(
        'Barra · tu día',
        pend
          ? `Tienes ${pend} tarea(s) pendiente(s).${next ? ` Próximo: ${next.title}.` : ''}`
          : `Sin tareas pendientes.${next ? ` Próximo: ${next.title}.` : ''}`
      );
    }

    // Tareas sin fecha recordadas una vez al día
    const undated = tasks.filter(t => !t.done && !t.due);
    if (undated.length && s.lastNoDate !== today) {
      s.lastNoDate = today;
      notifyNow('Barra · tareas sin fecha', `${undated.length} tarea(s) no tienen hora: ${undated.slice(0, 3).map(t => t.t).join(', ')}`);
    }

    // Cuotas bajas de la API
    if (aiLimits?.requests_remaining != null && aiLimits?.requests_limit > 0) {
      const ratio = aiLimits.requests_remaining / aiLimits.requests_limit;
      if (ratio <= 0.15 && s.lastLimits !== today) {
        s.lastLimits = today;
        notifyNow('Barra · cuotas IA', `Te quedan ${aiLimits.requests_remaining} peticiones de ${aiLimits.requests_limit}.`);
      }
    }

    save(KEY, s);
  }, [now, tasks, events, aiLimits, enabled]);
}
