import { invoke } from '@tauri-apps/api/core';
import { sendNotification, Schedule } from '@tauri-apps/plugin-notification';

export const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const pad = n => String(n).padStart(2, '0');
export const norm = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const taskLabel = t =>
  t.t + (t.due ? ' (' + new Date(t.due).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) + ')' : '');

export const load = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : d;
  } catch {
    return d;
  }
};

export const save = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

export const notifId = key => {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) % 2147483647 || 1;
};

export const findApp = (name, apps) => {
  const q = name.toLowerCase().trim().replace(/^(la|el|un|una)\s+/, '');
  if (!q) return null;
  return (
    apps.find(a => a.name.toLowerCase() === q) ||
    apps.find(a => a.name.toLowerCase().startsWith(q)) ||
    apps.find(a => a.name.toLowerCase().includes(q)) ||
    null
  );
};

export const notifyNow = async (title, body) => {
  try {
    await sendNotification({ title, body });
  } catch {}
};

export const scheduleNotice = async (key, when, title, body) => {
  const at = new Date(new Date(when).getTime() - 60 * 60 * 1000);
  if (isNaN(at) || at.getTime() <= Date.now()) return;
  const done = load('notices', []);
  if (done.includes(key)) return;
  try {
    await sendNotification({ id: notifId(key), title, body, schedule: Schedule.at(at) });
    save('notices', [...done, key]);
  } catch {}
};

/**
 * Síntesis de voz instantánea usando Web Speech API nativa de WebView2,
 * con fallback al comando Rust si speechSynthesis no está disponible.
 */
export async function speakText(text) {
  if (!text) return;
  try {
    await invoke('speak', { text });
    return;
  } catch {}
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'es-ES';
      utter.rate = 1.08;
      const voices = window.speechSynthesis.getVoices();
      const esVoice = voices.find(v => v.lang.startsWith('es'));
      if (esVoice) utter.voice = esVoice;
      window.speechSynthesis.speak(utter);
    } catch {}
  }
}

export function parseTaskTime(text) {
  const s = text.toLowerCase(), now = new Date();
  const timeMatch = s.match(/(?:a las|alas|las)\s*(\d{1,2})(?::(\d{2}))?/);
  const wdays = { domingo: 0, lunes: 1, martes: 2, miércoles: 3, miercoles: 3, jueves: 4, viernes: 5, sábado: 6, sabado: 6 };
  const wday = Object.keys(wdays).find(k => s.includes(k));
  const dateMatch = s.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (!timeMatch) return null;
  const d = new Date(now);
  d.setSeconds(0, 0);
  const hour = +timeMatch[1];
  const minute = +(timeMatch[2] || 0);
  if (dateMatch) d.setFullYear(d.getFullYear(), +dateMatch[2] - 1, +dateMatch[1]);
  else if (s.includes('pasado mañana')) d.setDate(d.getDate() + 2);
  else if (wday) {
    let delta = (wdays[wday] - d.getDay() + 7) % 7;
    if (delta === 0) delta = 7;
    d.setDate(d.getDate() + delta);
  } else if (s.includes('mañana')) d.setDate(d.getDate() + 1);
  d.setHours(hour, minute, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

export function stripTaskTime(text) {
  return text
    .replace(/(pasado mañana|mañana|hoy|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|(?:a las|alas|las)\s*\d{1,2}(?::\d{2})?|\d{1,2}\/\d{1,2})/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(de|para|que)\s+/i, '');
}

export function clockParts(now) {
  return {
    time: pad(now.getHours()) + ':' + pad(now.getMinutes()),
    date: days[now.getDay()] + ', ' + now.getDate() + ' ' + months[now.getMonth()]
  };
}

export function getUpcomingEvents(now, realEvent, localEvents) {
  const list = [];
  const nowMs = now.getTime() - 60000;
  if (realEvent?.start) {
    const d = new Date(realEvent.start);
    if (!isNaN(d) && d.getTime() >= nowMs) {
      list.push({ ...realEvent, source: 'Google iCal', isLocal: false });
    }
  }
  for (const ev of localEvents || []) {
    const d = new Date(ev.start);
    if (!isNaN(d) && d.getTime() >= nowMs) {
      const same = list.some(other => {
        const od = new Date(other.start);
        return (
          norm(other.title || '').toLowerCase() === norm(ev.title || '').toLowerCase() &&
          !isNaN(od) &&
          Math.abs(od.getTime() - d.getTime()) < 30 * 60 * 1000
        );
      });
      if (same) continue;
      list.push({ ...ev, source: 'Local', isLocal: true });
    }
  }
  list.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  return list;
}

export function eventInfo(now, nextEv) {
  if (nextEv?.start) {
    const d = new Date(nextEv.start);
    if (!isNaN(d)) {
      const diff = Math.max(0, Math.round((d - now) / 60000));
      const hour = nextEv.all_day ? 'todo el día' : pad(d.getHours()) + ':' + pad(d.getMinutes());
      const wait =
        diff >= 1440
          ? `en ${Math.floor(diff / 1440)} d`
          : diff >= 60
          ? `en ${Math.floor(diff / 60)} h ${pad(diff % 60)} min`
          : `en ${diff} min`;
      return {
        label: nextEv.title,
        hour,
        date: d.toLocaleDateString('es-ES', { dateStyle: 'medium' }),
        wait,
        real: true,
        allDay: !!nextEv.all_day,
        source: nextEv.source || 'iCal'
      };
    }
  }
  return { label: 'Sin eventos', hour: '—', wait: 'sin eventos', real: false, empty: true };
}

export function summarize(tasks, notes, now, event) {
  const c = clockParts(now),
    e = eventInfo(now, event),
    pend = tasks.filter(t => !t.done).map(taskLabel);
  const agenda = e.empty ? 'Sin próximos eventos' : `Próximo evento: ${e.label} a las ${e.hour} (${e.wait})`;
  return `Son las ${c.time} (${c.date}).\n${agenda}.\nTareas pendientes (${pend.length}): ${pend.length ? pend.join(', ') : 'ninguna'}.\nNotas: ${notes.split('\n').filter(Boolean)[0] || 'sin notas'}.`;
}

export function respond(q, tasks, notes, now, event, weather) {
  const s = q.toLowerCase().trim();
  if (/^(hola|buenas|hey|hi|hello)/.test(s)) return { text: 'Hola. Estoy en modo local: respondo con lo que hay en la barra, sin llamar a ningún servicio.' };
  if (/(resum|resumen|mi día|el día)/.test(s)) return { text: summarize(tasks, notes, now, event) };
  if (/(añad|agreg|crea|anota|recuérd|recordar).*tarea|^tarea\s*:|^recuérdame|^recordarme/.test(s)) {
    const m =
      s.match(/(?:añad\w*|agreg\w*|crea\w*|anota)\s+(?:una\s+)?tarea\s*:?\s*(.+)/) ||
      s.match(/tarea\s*:\s*(.+)/) ||
      s.match(/^(?:recuérdame|recordarme)\s+(.+)/);
    const raw = m ? m[1].trim() : '';
    const t = stripTaskTime(raw) || raw.replace(/^(de|para|que)\s+/, '');
    if (!t) return { text: 'Dime qué tarea añadir, por ejemplo: «añadir tarea: dentista mañana a las 10».' };
    const due = parseTaskTime(raw);
    return {
      text: due
        ? `Añadida: «${t}» para el ${new Date(due).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}. Te avisaré 1 h antes.`
        : `Añadida: «${t}». Sin hora, no hay aviso.`,
      task: t,
      due
    };
  }
  if (/(añad|agreg|anot|apunt|escribir).*nota|^nota\s*:|^anota\s+que|^apunta\s+que/.test(s)) {
    const m =
      s.match(/(?:añad\w*|agreg\w*|anot\w*|apunt\w*|escribir)\s+(?:una\s+)?nota\s*:?\s*(.+)/) ||
      s.match(/nota\s*:\s*(.+)/) ||
      s.match(/^(?:anota|apunta)\s+que\s+(.+)/);
    const t = m ? m[1].trim() : '';
    if (!t) return { text: 'Dime qué nota añadir, por ejemplo: «añadir nota: Comprar café».' };
    return { text: `Nota añadida: «${t}».`, note: t };
  }
  if (/(tarea|pendiente)/.test(s)) {
    const pend = tasks.filter(t => !t.done).map(taskLabel);
    return { text: pend.length ? 'Pendientes: ' + pend.join(', ') + '.' : 'No tienes tareas pendientes.' };
  }
  if (/(cita|evento|agenda|reunión|reunion)/.test(s)) {
    const e = eventInfo(now, event);
    return { text: e.empty ? 'No tienes próximos eventos.' : `Tu próximo evento es «${e.label}» el ${e.date} a las ${e.hour} (${e.wait}).` };
  }
  if (/(hora|reloj)/.test(s)) return { text: `Son las ${clockParts(now).time} del ${clockParts(now).date}.` };
  if (/(nota)/.test(s)) return { text: 'Tus notas empiezan por: «' + (notes.split('\n').filter(Boolean)[0] || 'ninguna') + '».' };
  if (/(clima|tiempo|weather)/.test(s)) {
    if (!weather || weather.error) return { text: 'No tengo datos del clima en este momento.' };
    return { text: `En ${weather.city}: ${weather.temp}°, ${weather.desc.toLowerCase()}. Mínima ${weather.min}° y máxima ${weather.max}°.` };
  }
  if (/(ayuda|ayúdame|qué puedes|que puedes|puedes hacer)/.test(s))
    return {
      text: 'Puedo: resumir tu día, agendar eventos, añadir tareas y notas, controlar la música y abrir apps. Prueba «agendar reunión mañana a las 10» o «pausar música».'
    };
  return {
    text: 'Modo local: aún no hay modelo conectado. Prueba «resumen del día», «agendar cita mañana a las 10», «añadir tarea: ...», «hora» o «ayuda».'
  };
}
