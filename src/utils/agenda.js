/** Utilidades puras para la agenda unificada (eventos, tareas y fechas clave). */

const KIND_LABELS = {
  evento: { es: 'Evento', en: 'Event' },
  renovacion: { es: 'Renovación', en: 'Renewal' },
  pago: { es: 'Pago', en: 'Payout' },
  cuota: { es: 'Cuota IA', en: 'AI limit' },
  tarea: { es: 'Tarea', en: 'Task' }
};

/** Convierte una duración de cabecera HTTP ("1m30s", "45s", "2h") en fecha. */
export function parseResetDate(text, now = new Date()) {
  const value = String(text || '');
  const pattern = /(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)/gi;
  const units = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  let total = 0;
  let found = false;
  let match;
  while ((match = pattern.exec(value)) !== null) {
    total += Number(match[1]) * units[match[2].toLowerCase()];
    found = true;
  }
  return found ? new Date(now.getTime() + total) : null;
}

export function buildAgendaItems({
  now, events = [], tasks = [], aiLimits = null, lang = 'es'
} = {}) {
  const en = lang === 'en';
  const items = [];

  const add = (id, title, when, source, kind, isLocal = false) => {
    const at = when instanceof Date ? when : new Date(when);
    if (!title || isNaN(at.getTime())) return;
    if (at.getTime() < now.getTime() - 60 * 60 * 1000) return;
    const labels = KIND_LABELS[kind] || KIND_LABELS.evento;
    items.push({
      id, title, at, source, kind,
      label: labels[en ? 'en' : 'es'],
      isLocal
    });
  };

  (Array.isArray(events) ? events : []).forEach((ev, i) => {
    if (ev) add(ev.id || `e:${i}`, ev.title, ev.start,
      ev.source || (en ? 'Calendar' : 'Calendario'), ev.kind || 'evento', !!ev.isLocal);
  });

  (Array.isArray(tasks) ? tasks : []).forEach((task, i) => {
    if (task && !task.done && task.due) {
      add(`t:${i}`, task.t, task.due, en ? 'Task' : 'Tarea', 'tarea');
    }
  });

  const reset = parseResetDate(aiLimits?.reset_requests, now);
  if (reset) {
    add('cuota-ia', en ? 'AI limit resets' : 'Renovación de cuota IA',
      reset, 'IA', 'cuota');
  }

  items.sort((a, b) => a.at.getTime() - b.at.getTime());
  return items;
}
