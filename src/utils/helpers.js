import { invoke } from '@tauri-apps/api/core';
import { sendNotification, cancel } from '@tauri-apps/plugin-notification';

export const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const pad = n => String(n).padStart(2, '0');
export const fmtTime = seconds => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);

/** Hora hablada: omite los minutos cuando son en punto (10:00 -> 10). */
export const speakTime = (value, lang = 'es') => {
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.getMinutes() === 0 ? String(d.getHours()) : `${d.getHours()}:${pad(d.getMinutes())}`;
};
export const norm = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Detecta peticiones de agendado, incluidas respuestas con fecha y hora a una pregunta previa. */
export const isScheduleRequest = text => {
  const s = String(text || '');
  if (/(agend|agente|agendarme|agendame|crear evento|añadir evento|poner en el calendario|programar|ponme.*cita|ponme.*reun|nueva cita|nuevo evento)/i.test(s)) return true;
  if (/(qué|que|cual|cuál|tengo|próximo|proximo|hay|ver|lista|dime)\b/i.test(s)) return false;
  const what = /\b(cita|reunión|reunion|evento|ecograf\w*|dentista|médic\w*|medic\w*|control|visita)\b/i.test(s);
  const when = /(mañana|hoy|pasado mañana|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|a las\s*\d|las\s*\d|\d{1,2}\/\d{1,2}|\d{1,2}\s+de\s+\w+|del\s+\d{2}|\d{4})/i.test(s);
  return what && when;
};
export const taskLabel = (t, lang = 'es') => {
  if (!t?.due) return t?.t || '';
  const d = new Date(t.due);
  if (isNaN(d.getTime())) return t.t;
  const locale = lang === 'en' ? 'en-GB' : 'es-ES';
  return `${t.t} (${d.toLocaleDateString(locale, { dateStyle: 'medium' })}, ${speakTime(d, lang)})`;
};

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

/**
 * Avisos programados.
 *
 * El plugin de notificaciones solo implementa `Schedule` en móvil; en escritorio
 * ignora la programación y muestra el aviso al instante. Por eso guardamos los
 * avisos pendientes y los disparamos nosotros con `runDueNotices`.
 */
const PENDING = 'notices_pending';

export const scheduleNotice = (key, when, title, body) => {
  const eventAt = new Date(when).getTime();
  const at = eventAt - 60 * 60 * 1000;
  if (isNaN(eventAt) || at <= Date.now()) return;
  const pending = load(PENDING, []);
  const list = Array.isArray(pending) ? pending : [];
  if (list.some(n => n && n.key === key)) return;
  save(PENDING, [...list, { key, at, until: eventAt, title, body }]);
};

/** Separa los avisos que toca mostrar ahora de los que siguen pendientes. */
export const dueNotices = (pending, nowMs) => {
  const list = Array.isArray(pending) ? pending.filter(Boolean) : [];
  const due = list.filter(n => n.at <= nowMs && nowMs <= (n.until ?? Infinity));
  const rest = list.filter(n => !(n.at <= nowMs) && !(nowMs > (n.until ?? Infinity)));
  return { due, rest };
};

/** Dispara los avisos vencidos y descarta los que ya no tienen sentido. */
export const runDueNotices = () => {
  const pending = load(PENDING, []);
  if (!Array.isArray(pending) || !pending.length) return 0;
  const { due, rest } = dueNotices(pending, Date.now());
  if (rest.length !== pending.length) save(PENDING, rest);
  due.forEach(n => notifyNow(n.title, n.body));
  return due.length;
};

export const clearNotice = key => {
  cancel(notifId(key)).catch(() => {});
  const pending = load(PENDING, []);
  save(PENDING, (Array.isArray(pending) ? pending : []).filter(n => n && n.key !== key));
  save('notices', load('notices', []).filter(k => k !== key));
};

/**
 * Síntesis de voz natural (Elvira, edge-tts) reproducida dentro de la app.
 * Si el WebView bloquea la reproducción, usa el reproductor del sistema;
 * como último recurso, la voz del navegador.
 */
let voiceAudio = null;
let voiceUrl = null;
let activeUtterance = null;

// Estado de la voz para animar la cara mientras Wen habla.
const speechListeners = new Set();
let speechGen = 0;
export function onSpeechState(fn) {
  speechListeners.add(fn);
  return () => speechListeners.delete(fn);
}
function emitSpeech(on, gen = speechGen) {
  if (!on && gen !== speechGen) return; // ignora el fin de una reproducción anterior
  speechListeners.forEach(fn => { try { fn(on); } catch {} });
}

/* Nivel del micrófono mientras Wen escucha (0–1). */
let micCtx = null;
let micAnalyser = null;
let micSource = null;
let micData = null;

export function getMicLevel() {
  if (!micAnalyser || !micData) return 0;
  try {
    micAnalyser.getByteTimeDomainData(micData);
    let sum = 0;
    for (let i = 0; i < micData.length; i++) {
      const v = (micData[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / micData.length) * 3.4);
  } catch {
    return 0;
  }
}

/** Enlaza el nivel del micrófono al stream de grabación. */
export function startMicLevel(stream) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !stream) return;
    if (!micCtx) {
      micCtx = new Ctx();
      micAnalyser = micCtx.createAnalyser();
      micAnalyser.fftSize = 512;
      micAnalyser.smoothingTimeConstant = 0.6;
      micData = new Uint8Array(micAnalyser.fftSize);
    }
    if (micCtx.state === 'suspended') micCtx.resume().catch(() => {});
    if (micSource) micSource.disconnect();
    micSource = micCtx.createMediaStreamSource(stream);
    // Sin conexión a destination: solo medimos, no reproducimos el micro.
    micSource.connect(micAnalyser);
  } catch {}
}

export function stopMicLevel() {
  try { if (micSource) micSource.disconnect(); } catch {}
  micSource = null;
  if (micData) micData.fill(128);
}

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
    const gen = ++speechGen;
    voiceAudio.onended = () => emitSpeech(false, gen);
    voiceAudio.onerror = () => emitSpeech(false, gen);
    await voiceAudio.play();
    emitSpeech(true, gen);
    return true;
  } catch {
    emitSpeech(false);
    return false;
  }
}

// Texto limpio para leer en voz alta: sin markdown, emojis ni enlaces largos.
export function speechText(text, lang = 'es') {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, lang === 'en' ? 'link' : 'enlace')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_#>]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s*[·•]\s*/g, ', ')
    .replace(/\s*→\s*/g, ' a ')
    .replace(/\s*…\s*/g, ', ')
    // La voz no debe leer «10:00» ni «10 y 0»: son las 10.
    .replace(/\b(\d{1,2}):00\b/g, '$1')
    .replace(/\b(\d{1,2})\s+y\s+(?:0|cero)\b/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function getBrowserVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length) return Promise.resolve(existing);
  return new Promise(resolve => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', done);
      resolve(window.speechSynthesis.getVoices() || []);
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', done);
    setTimeout(done, 400);
  });
}

async function speakWithBrowser(spoken, lang = 'es', voice = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    synth.resume?.();
    const voices = await getBrowserVoices();
    const wanted = String(lang || 'es').toLowerCase().replace('_', '-');
    const root = wanted.split('-')[0];
    const matches = voices.filter(v => {
      const vl = v.lang.toLowerCase().replace('_', '-');
      return vl.startsWith(wanted) || vl.startsWith(root);
    });
    const natural = matches.find(v => /neural|natural|google|microsoft|elvira|ximena|helena|lucia|monica|aria|sonia/i.test(v.name));
    const hint = String(voice?.voice || '').toLowerCase().replace('neural', '').split('-').pop();
    const hinted = hint && hint !== 'browser' ? matches.find(v => v.name.toLowerCase().includes(hint)) : null;
    const chosen = hinted || natural || matches[0];
    if (!voices.length) return false;

    const utter = new SpeechSynthesisUtterance(spoken);
    activeUtterance = utter;
    utter.lang = chosen?.lang || (root === 'es' ? 'es-ES' : wanted);
    if (chosen) utter.voice = chosen;
    const rate = parseFloat(String(voice?.rate || '').replace('%', ''));
    const pitch = parseFloat(String(voice?.pitch || '').replace('Hz', ''));
    utter.rate = Number.isFinite(rate) ? Math.min(1.4, Math.max(0.6, 1 + rate / 100)) : 0.96;
    utter.pitch = Number.isFinite(pitch) ? Math.min(1.4, Math.max(0.7, 1 + pitch / 10)) : 1.04;
    utter.volume = 1;

    const gen = ++speechGen;
    return await new Promise(resolve => {
      let started = false;
      const timer = setTimeout(() => {
        if (!started) {
          emitSpeech(false, gen);
          resolve(false);
        }
      }, 1500);
      utter.onstart = () => {
        started = true;
        clearTimeout(timer);
        emitSpeech(true, gen);
        resolve(true);
      };
      utter.onend = () => {
        clearTimeout(timer);
        if (activeUtterance === utter) activeUtterance = null;
        emitSpeech(false, gen);
      };
      utter.onerror = () => {
        clearTimeout(timer);
        if (activeUtterance === utter) activeUtterance = null;
        emitSpeech(false, gen);
        if (!started) resolve(false);
      };
      synth.speak(utter);
    });
  } catch {
    return false;
  }
}

export async function speakText(text, lang = 'es', voice = {}) {
  const spoken = speechText(text, lang);
  if (!spoken) return 'empty';
  const ttsArgs = {
    text: spoken,
    lang,
    voice: voice?.voice || undefined,
    rate: voice?.rate || undefined,
    pitch: voice?.pitch || undefined
  };
  // 1. Voces neuronales de edge-tts (salvo que se elija solo navegador).
  if (voice?.voice !== 'browser') {
    let b64 = '';
    try {
      b64 = await invoke('speak', ttsArgs);
    } catch {}
    if (typeof b64 === 'string' && b64.length > 200) {
      if (await playInApp(b64)) return 'native';
      try {
        await invoke('speak_external', ttsArgs);
        emitSpeech(true, ++speechGen);
        return 'external';
      } catch {}
    }
  }
  // 2. Respaldo: la voz local del navegador (Web Speech API).
  if (await speakWithBrowser(spoken, lang, voice)) return 'browser';
  // 3. Último respaldo local: voz nativa de Windows (System.Speech).
  try {
    const gen = ++speechGen;
    emitSpeech(true, gen);
    await invoke('speak_sapi', { text: spoken });
    emitSpeech(false, gen);
    return 'sapi';
  } catch {
    emitSpeech(false);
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

export function clockParts(now, lang = 'es') {
  const date = lang === 'en'
    ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(now)
    : days[now.getDay()] + ', ' + now.getDate() + ' ' + months[now.getMonth()];
  return {
    time: speakTime(now, lang),
    date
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

export function eventInfo(now, nextEv, lang = 'es') {
  const en = lang === 'en';
  if (nextEv?.start) {
    const d = new Date(nextEv.start);
    if (!isNaN(d)) {
      const diff = Math.max(0, Math.round((d - now) / 60000));
      const hour = nextEv.all_day ? (en ? 'all day' : 'todo el día') : speakTime(d, lang);
      const wait =
        diff >= 1440
          ? (en ? `in ${Math.floor(diff / 1440)} d` : `en ${Math.floor(diff / 1440)} d`)
          : diff >= 60
          ? (en ? `in ${Math.floor(diff / 60)} h ${pad(diff % 60)} min` : `en ${Math.floor(diff / 60)} h ${pad(diff % 60)} min`)
          : (en ? `in ${diff} min` : `en ${diff} min`);
      return {
        label: nextEv.title,
        hour,
        date: d.toLocaleDateString(en ? 'en-GB' : 'es-ES', { dateStyle: 'medium' }),
        wait,
        real: true,
        allDay: !!nextEv.all_day,
        source: nextEv.source || 'iCal'
      };
    }
  }
  return { label: en ? 'No events' : 'Sin eventos', hour: '—', wait: en ? 'no events' : 'sin eventos', real: false, empty: true };
}

export function summarize(tasks, notes, now, event, lang = 'es') {
  const en = lang === 'en';
  const c = clockParts(now, lang),
    e = eventInfo(now, event, lang),
    pend = tasks.filter(t => !t.done).map(x => taskLabel(x, lang));
  const agenda = e.empty
    ? (en ? 'No upcoming events' : 'Sin próximos eventos')
    : (en ? `Next event: ${e.label} at ${e.hour} (${e.wait})` : `Próximo evento: ${e.label} a las ${e.hour} (${e.wait})`);
  return en
    ? `It is ${c.time} (${c.date}).\n${agenda}.\nPending tasks (${pend.length}): ${pend.length ? pend.join(', ') : 'none'}.\nNotes: ${notes.split('\n').filter(Boolean)[0] || 'none'}.`
    : `Son las ${c.time} (${c.date}).\n${agenda}.\nTareas pendientes (${pend.length}): ${pend.length ? pend.join(', ') : 'ninguna'}.\nNotas: ${notes.split('\n').filter(Boolean)[0] || 'sin notas'}.`;
}

const WEATHER_FILLERS = /\b(ahora|hoy|mañana|esta (?:tarde|noche|semana)|por favor|en este momento)\b/gi;

// Extrae la ciudad de una pregunta del tipo «¿qué tiempo hace en Londres?».
export function weatherCityFrom(q) {
  const s = String(q || '').replace(/[¿?¡!]/g, ' ');
  const m = s.match(/(?:clima|tiempo|temperatura|weather|forecast)\s+(?:hace\s+)?(?:en|de|para|in)\s+(.+)/i);
  if (!m) return '';
  const city = m[1]
    .replace(WEATHER_FILLERS, ' ')
    .replace(/\b(?:hace|hay|está|esta)\b[^]*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:]+|[\s.,;:]+$/g, '')
    .split(/\s+/).slice(0, 4).join(' ');
  return city.length >= 2 ? city : '';
}

export function respond(q, tasks, notes, now, event, weather, lang = 'es') {
  const s = q.toLowerCase().trim();
  const en = lang === 'en';
  if (/^(hola|buenas|hey|hi|hello)/.test(s)) return { text: en ? 'Hi, I am Wen, your assistant. I am in local mode: I answer with what is on the bar, without calling any service.' : 'Hola, soy Wen, tu asistente. Estoy en modo local: respondo con lo que hay en la barra, sin llamar a ningún servicio.' };
  if (/(resum|resumen|mi día|el día|day summary|summarize)/.test(s)) return { text: summarize(tasks, notes, now, event, lang) };
  if (/(añad|agreg|crea|anota|apunt|recuérd|recordar).*tarea|^tarea\s*:|^recuérdame|^recordarme|add task|remind me/.test(s)) {
    const m =
      s.match(/(?:añad\w*|agreg\w*|crea\w*|anota\w*|apunt\w*)\s+(?:una\s+)?tarea\s*:?\s*(.+)/) ||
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
        ? `${en ? 'Added' : 'Añadida'}: «${t}» ${en ? 'for' : 'para el'} ${new Date(due).toLocaleDateString(en ? 'en-GB' : 'es-ES', { dateStyle: 'medium' })}, ${speakTime(due, lang)}. ${en ? 'I will remind you one hour before.' : 'Te avisaré una hora antes.'}`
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
    const pend = tasks.filter(t => !t.done).map(x => taskLabel(x, lang));
    return { text: pend.length ? `${en ? 'Pending' : 'Pendientes'}: ${pend.join(', ')}.` : (en ? 'You have no pending tasks.' : 'No tienes tareas pendientes.') };
  }
  if (/(cita|evento|agenda|reunión|reunion|appointment|event)/.test(s)) {
    const e = eventInfo(now, event, lang);
    return { text: e.empty ? (en ? 'You have no upcoming events.' : 'No tienes próximos eventos.') : (en ? `Your next event is "${e.label}" on ${e.date} at ${e.hour} (${e.wait}).` : `Tu próximo evento es «${e.label}» el ${e.date} a las ${e.hour} (${e.wait}).`) };
  }
  if (/(hora|reloj|time)/.test(s)) return { text: en ? `It is ${clockParts(now, lang).time}.` : `Son las ${clockParts(now, lang).time} del ${clockParts(now, lang).date}.` };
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
