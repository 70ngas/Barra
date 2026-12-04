/**
 * Motor de avisos proactivos, separado del hook para poder probarlo sin React.
 * Recibe el estado de la app y devuelve los avisos a emitir y el estado nuevo.
 * Durante las horas de silencio los avisos se guardan en `state.queue` y se
 * entregan cuando termina la franja o cuando la persona los pide.
 */

const dayKey = now => new Date(now).toISOString().slice(0, 10);

const minutesOf = value => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
};

/** Comprueba una franja HH:MM, también si cruza la medianoche (22:00-08:00). */
export function isQuietHour(now, quiet = {}) {
  if (!quiet || !quiet.enabled) return false;
  const start = minutesOf(quiet.start);
  const end = minutesOf(quiet.end);
  if (start == null || end == null || start === end) return false;
  const d = new Date(now);
  const current = d.getHours() * 60 + d.getMinutes();
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

const isWet = weather => {
  const probability = Number(weather?.rainProb);
  if (Number.isFinite(probability)) return probability >= 50;
  return RAIN_CODES.has(Number(weather?.code));
};

export function proactiveNotices({
  now,
  tasks = [],
  events = [],
  aiLimits = null,
  weather = null,
  quiet = null,
  state = {},
  lang = 'es'
} = {}) {
  const s = state && typeof state === 'object' ? { ...state } : {};
  const en = lang === 'en';
  const notices = [];
  const day = new Date(now);
  const today = dayKey(now);
  const upcoming = Array.isArray(events) ? events.filter(Boolean) : [];
  const pending = [];

  // Resumen diario al empezar el día (una vez).
  if (s.lastDaily !== today && day.getHours() >= 8) {
    s.lastDaily = today;
    const pend = (Array.isArray(tasks) ? tasks : []).filter(t => t && !t.done).length;
    const next = upcoming[0];
    pending.push({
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
  const undated = (Array.isArray(tasks) ? tasks : []).filter(t => t && !t.done && !t.due);
  if (undated.length && s.lastNoDate !== today) {
    s.lastNoDate = today;
    pending.push({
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
      pending.push({
        title: en ? 'Barra · AI limits' : 'Barra · cuotas IA',
        body: en
          ? `${aiLimits.requests_remaining} requests left out of ${aiLimits.requests_limit}.`
          : `Te quedan ${aiLimits.requests_remaining} peticiones de ${aiLimits.requests_limit}.`
      });
    }
  }

  // Clima ligado a la agenda: paraguas cuando llueve y hay algo previsto.
  if (isWet(weather) && s.lastWeather !== today) {
    const next = upcoming.find(ev => {
      const at = new Date(ev.start).getTime();
      return !isNaN(at) && at >= day.getTime() - 60 * 1000;
    });
    if (next) {
      s.lastWeather = today;
      const when = new Date(next.start).toLocaleString(en ? 'en-GB' : 'es-ES', {
        dateStyle: 'short', timeStyle: 'short'
      });
      pending.push({
        title: en ? 'Barra · weather' : 'Barra · el tiempo',
        body: en
          ? `Rain or snow expected: ${next.title} is on ${when}. Take an umbrella.`
          : `Lluvia o nieve prevista: ${next.title} es el ${when}. Lleva paraguas.`
      });
    }
  }

  const queued = Array.isArray(s.queue) ? s.queue.filter(Boolean) : [];
  if (isQuietHour(now, quiet)) {
    s.queue = [...queued, ...pending].slice(-30);
    return { state: s, notices: [], held: true };
  }

  s.queue = [];
  notices.push(...queued, ...pending);
  return { state: s, notices, held: false };
}
