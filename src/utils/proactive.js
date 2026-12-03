/**
 * Motor de avisos proactivos, separado del hook para poder probarlo sin React.
 * Recibe el estado de la app y devuelve los avisos a emitir y el estado nuevo.
 */
export function proactiveNotices({
  now,
  tasks = [],
  events = [],
  aiLimits = null,
  state = {},
  lang = 'es'
} = {}) {
  const s = { ...state };
  const en = lang === 'en';
  const notices = [];
  const day = new Date(now);
  const today = day.toISOString().slice(0, 10);

  // Resumen diario al empezar el día (una vez).
  if (s.lastDaily !== today && day.getHours() >= 8) {
    s.lastDaily = today;
    const pend = tasks.filter(t => t && !t.done).length;
    const next = events?.[0];
    notices.push({
      title: en ? 'Barra · your day' : 'Barra · tu día',
      body: pend
        ? en
          ? `You have ${pend} pending task(s).${next ? ` Next: ${next.title}.` : ''}`
          : `Tienes ${pend} tarea(s) pendiente(s).${next ? ` Próximo: ${next.title}.` : ''}`
        : en
          ? `No pending tasks.${next ? ` Next: ${next.title}.` : ''}`
          : `Sin tareas pendientes.${next ? ` Próximo: ${next.title}.` : ''}`
    });
  }

  // Tareas sin fecha recordadas una vez al día.
  const undated = tasks.filter(t => t && !t.done && !t.due);
  if (undated.length && s.lastNoDate !== today) {
    s.lastNoDate = today;
    notices.push({
      title: en ? 'Barra · tasks without a date' : 'Barra · tareas sin fecha',
      body: en
        ? `${undated.length} task(s) have no time: ${undated.slice(0, 3).map(t => t.t).join(', ')}`
        : `${undated.length} tarea(s) no tienen hora: ${undated.slice(0, 3).map(t => t.t).join(', ')}`
    });
  }

  // Cuotas bajas de la API.
  if (aiLimits?.requests_remaining != null && aiLimits?.requests_limit > 0) {
    const ratio = aiLimits.requests_remaining / aiLimits.requests_limit;
    if (ratio <= 0.15 && s.lastLimits !== today) {
      s.lastLimits = today;
      notices.push({
        title: en ? 'Barra · AI limits' : 'Barra · cuotas IA',
        body: en
          ? `${aiLimits.requests_remaining} requests left out of ${aiLimits.requests_limit}.`
          : `Te quedan ${aiLimits.requests_remaining} peticiones de ${aiLimits.requests_limit}.`
      });
    }
  }

  return { state: s, notices };
}
