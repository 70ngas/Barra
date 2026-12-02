import { invoke } from '@tauri-apps/api/core';
import { sendNotification, cancel, Schedule } from '@tauri-apps/plugin-notification';

export const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const pad = n => String(n).padStart(2, '0');
export const fmtTime = seconds => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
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
  if (load('notices', []).includes(key)) return;
  try {
    await sendNotification({ id: notifId(key), title, body, schedule: Schedule.at(at) });
    const latest = load('notices', []);
    if (!latest.includes(key)) save('notices', [...latest, key]);
  } catch {}
};

export const clearNotice = key => {
  cancel(notifId(key)).catch(() => {});
  save('notices', load('notices', []).filter(k => k !== key));
};

/**
 * Síntesis de voz natural (Elvira, edge-tts) reproducida dentro de la app.
 * Si el WebView bloquea la reproducción, usa el reproductor del sistema;
 * como último recurso, la voz del navegador.
 */
let voiceAudio = null;
let voiceUrl = null;

function base64ToBlob(b64, mime) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function playInApp(b64) {
  if (typeof Audio === 'undefined') return false;
  try {
    if (voiceAudio) voiceAudio.pause();
    if (voiceUrl) { URL.revokeObjectURL(voiceUrl); voiceUrl = null; }
    voiceUrl = URL.createObjectURL(base64ToBlob(b64, 'audio/mpeg'));
    voiceAudio = new Audio(voiceUrl);
    await voiceAudio.play();
    return true;
  } catch (e) {
    console.warn('barra: no se pudo reproducir dentro de la app', e?.message || e);
    return false;
  }
}

export async function speakText(text) {
  if (!text) return 'empty';
  try {
    const b64 = await invoke('speak', { text });
    if (typeof b64 === 'string' && b64.length > 200 && (await playInApp(b64))) return 'native';
  } catch (e) {
    console.warn('barra: voz natural no disponible', e?.message || e);
  }
  try {
    await invoke('speak_external', { text });
    return 'external';
  } catch (e) {
    console.warn('barra: reproductor del sistema no disponible', e?.message || e);
  }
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
      return 'browser';
    } catch (err) {
      console.warn('barra: no se pudo hablar', err?.message || err);
    }
  }
  return 'failed';
}

export function parseTaskTime(text) {
  const s = text.toLowerCase(), now = new Date();
  const timeMatch = s.match(/(?:a las|alas|las|at)\s*(\d{1,2})(?::(\d{2}))?/);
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
  } else if (s.includes('mañana') || s.includes('tomorrow')) d.setDate(d.getDate() + 1);
  d.setHours(hour, minute, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

export function stripTaskTime(text) {
  return text
    .replace(/(pasado mañana|mañana|hoy|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|(?:a las|alas|las)\s*\d{1,2}(?::\d{2})?|\d{1,2}\/\d{1,2})/gi, '')
    .replace(/\b(tomorrow|today|yesterday)\b/gi, '')
    .replace(/\b(at|on|the)\s+\d{1,2}(?::\d{2})?\b/gi, '')
    .replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(de|para|que|to|for)\s+/i, '');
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

export function respond(q, tasks, notes, now, event, weather, lang = 'es') {
  const s = q.toLowerCase().trim();
  const en = lang === 'en';
  if (/^(hola|buenas|hey|hi|hello)/.test(s)) return { text: en ? 'Hi. I am in local mode: I answer with what is on the bar, without calling any service.' : 'Hola. Estoy en modo local: respondo con lo que hay en la barra, sin llamar a ningún servicio.' };
  if (/(resum|resumen|mi día|el día|day summary|summarize)/.test(s)) return { text: summarize(tasks, notes, now, event) };
  if (/(añad|agreg|crea|anota|recuérd|recordar).*tarea|^tarea\s*:|^recuérdame|^recordarme|add task|remind me/.test(s)) {
    const m =
      s.match(/(?:añad\w*|agreg\w*|crea\w*|anota)\s+(?:una\s+)?tarea\s*:?\s*(.+)/) ||
      s.match(/tarea\s*:\s*(.+)/) ||
      s.match(/^(?:recuérdame|recordarme)\s+(.+)/) ||
      s.match(/^add task\s*:?\s*(.+)/) ||
      s.match(/^remind me to\s+(.+)/);
    const raw = m ? m[1].trim() : '';
    const t = stripTaskTime(raw) || raw.replace(/^(de|para|que)\s+/, '');
    if (!t) return { text: en ? 'Tell me which task to add, e.g. "add task: dentist tomorrow at 10".' : 'Dime qué tarea añadir, por ejemplo: «añadir tarea: dentista mañana a las 10».' };
    const due = parseTaskTime(raw);
    return {
      text: due
        ? `${en ? 'Added' : 'Añadida'}: «${t}» ${en ? 'for' : 'para el'} ${new Date(due).toLocaleString(en ? 'en-GB' : 'es-ES', { dateStyle: 'medium', timeStyle: 'short' })}. ${en ? 'I will remind you 1 h before.' : 'Te avisaré 1 h antes.'}`
        : `${en ? 'Added' : 'Añadida'}: «${t}». ${en ? 'No time, no reminder.' : 'Sin hora, no hay aviso.'}`,
      task: t,
      due
    };
  }
  if (/(añad|agreg|anot|apunt|escribir).*nota|^nota\s*:|^anota\s+que|^apunta\s+que|add note/.test(s)) {
    const m =
      s.match(/(?:añad\w*|agreg\w*|anot\w*|apunt\w*|escribir)\s+(?:una\s+)?nota\s*:?\s*(.+)/) ||
      s.match(/nota\s*:\s*(.+)/) ||
      s.match(/^(?:anota|apunta)\s+que\s+(.+)/) ||
      s.match(/^add note\s*:?\s*(.+)/);
    const t = m ? m[1].trim() : '';
    if (!t) return { text: en ? 'Tell me which note to add, e.g. "add note: Buy coffee".' : 'Dime qué nota añadir, por ejemplo: «añadir nota: Comprar café».' };
    return { text: `${en ? 'Note added' : 'Nota añadida'}: «${t}».`, note: t };
  }
  if (/(tarea|pendiente|task|pending)/.test(s)) {
    const pend = tasks.filter(t => !t.done).map(taskLabel);
    return { text: pend.length ? `${en ? 'Pending' : 'Pendientes'}: ${pend.join(', ')}.` : (en ? 'You have no pending tasks.' : 'No tienes tareas pendientes.') };
  }
  if (/(cita|evento|agenda|reunión|reunion|appointment|event)/.test(s)) {
    const e = eventInfo(now, event);
    return { text: e.empty ? (en ? 'You have no upcoming events.' : 'No tienes próximos eventos.') : (en ? `Your next event is "${e.label}" on ${e.date} at ${e.hour} (${e.wait}).` : `Tu próximo evento es «${e.label}» el ${e.date} a las ${e.hour} (${e.wait}).`) };
  }
  if (/(hora|reloj|time)/.test(s)) return { text: en ? `It is ${clockParts(now).time}.` : `Son las ${clockParts(now).time} del ${clockParts(now).date}.` };
  if (/(nota|note)/.test(s)) return { text: (en ? 'Your notes start with: "' : 'Tus notas empiezan por: «') + (notes.split('\n').filter(Boolean)[0] || (en ? 'none' : 'ninguna')) + (en ? '".' : '».') };
  if (/(clima|tiempo|weather)/.test(s)) {
    if (!weather || weather.error) return { text: en ? 'I have no weather data right now.' : 'No tengo datos del clima en este momento.' };
    return { text: en ? `In ${weather.city}: ${weather.temp}°, ${weather.desc.toLowerCase()}. Low ${weather.min}° and high ${weather.max}°.` : `En ${weather.city}: ${weather.temp}°, ${weather.desc.toLowerCase()}. Mínima ${weather.min}° y máxima ${weather.max}°.` };
  }
  if (/(ayuda|ayúdame|qué puedes|que puedes|puedes hacer|help)/.test(s))
    return {
      text: en ? 'I can: summarize your day, schedule events, add tasks and notes, control music and open apps. Try "schedule meeting tomorrow at 10" or "pause music".' : 'Puedo: resumir tu día, agendar eventos, añadir tareas y notas, controlar la música y abrir apps. Prueba «agendar reunión mañana a las 10» o «pausar música».'
    };
  return {
    text: en ? 'Local mode: no model connected yet. Try "day summary", "schedule appointment tomorrow at 10", "add task: ...", "time" or "help".' : 'Modo local: aún no hay modelo conectado. Prueba «resumen del día», «agendar cita mañana a las 10», «añadir tarea: ...», «hora» o «ayuda».'
  };
}
