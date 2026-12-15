/**
 * Contexto de módulos para Wen: lo que la interfaz ya sabe (GitHub,
 * Pomodoro, cuotas IA, eventos —incluidos los de iCal— y clima actual)
 * y el backend no ve. Viaja en cada mensaje y Wen lo usa como verdad en
 * vez de inventar datos de módulos a los que no tenía acceso.
 */

const pad2 = n => String(n).padStart(2, '0');

const DESCRIPTIONS_EN = {
  0: 'Clear', 1: 'Partly cloudy', 2: 'Cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Fog', 51: 'Drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  61: 'Rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Snow', 73: 'Snow',
  75: 'Heavy snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers',
  95: 'Storm',
};
const describeCodeEn = code => DESCRIPTIONS_EN[code] || 'Changing weather';

function fmtDateTime(value) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// Tiempos como los diría una persona («hace 2 horas», «ayer por la
// tarde», «mañana a las 10:00»): con fechas exactas Wen leía la lista
// literal y sonaba a robot.
function dayDiff(d, now) {
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86400000);
}

function partOfDay(d, en) {
  const h = d.getHours();
  if (en) return h < 12 ? 'morning' : h < 21 ? 'afternoon' : 'evening';
  return h < 12 ? 'mañana' : h < 21 ? 'tarde' : 'noche';
}

function fmtRelativePast(value, now, en) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  const mins = Math.round((now - d) / 60000);
  if (mins < 2) return en ? 'just now' : 'hace un momento';
  if (mins < 60) return en ? `${mins} minutes ago` : `hace ${mins} minutos`;
  const days = dayDiff(d, now);
  if (days === 0) {
    const hours = Math.round(mins / 60);
    return en
      ? `${hours} hour${hours === 1 ? '' : 's'} ago`
      : `hace ${hours} hora${hours === 1 ? '' : 's'}`;
  }
  if (days === -1) return en ? `yesterday ${partOfDay(d, en)}` : `ayer por la ${partOfDay(d, en)}`;
  if (days === -2) return en ? 'the day before yesterday' : 'anteayer';
  return en ? `${-days} days ago` : `hace ${-days} días`;
}

function fmtRelativeFuture(value, now, en) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const days = dayDiff(d, now);
  if (days === 0) return en ? `today at ${time}` : `hoy a las ${time}`;
  if (days === 1) return en ? `tomorrow at ${time}` : `mañana a las ${time}`;
  if (days === 2) return en ? `the day after tomorrow at ${time}` : `pasado mañana a las ${time}`;
  if (days > 2 && days < 7) {
    const weekday = d.toLocaleDateString(en ? 'en-GB' : 'es-ES', { weekday: 'long' });
    return en ? `on ${weekday} at ${time}` : `el ${weekday} a las ${time}`;
  }
  return fmtDateTime(value);
}

function fmtCountdown(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

export function buildModuleContext({
  lang = 'es',
  githubUser = '',
  githubEvents = [],
  githubLabel = null,
  githubError = null,
  pomodoro = null,
  aiLimits = null,
  upcomingEvents = [],
  weather = null,
  now = new Date(),
} = {}) {
  const en = lang === 'en';
  const lines = [];

  // Cómo contar estos datos: sin esto el modelo recitaba la lista tal
  // cual, fechas incluidas, y sonaba a robot.
  lines.push(en
    ? 'Live data from Barra modules (use it only when it is relevant or asked about; a greeting is answered with a greeting, not with data; tell it in your own words, briefly and naturally, like a person; never read the list out loud; give an exact figure only if asked):'
    : 'Datos en vivo de los módulos de Barra (úsalos solo si vienen a cuento o te preguntan por ellos; a un saludo se responde saludando, no con datos; cuéntalos con tus palabras, breve y natural, como una persona; nunca leas la lista tal cual; da el dato exacto solo si te lo piden):');

  // GitHub: usuario y actividad ya descargada por el módulo.
  const user = String(githubUser || '').trim();
  if (!user) {
    lines.push(en ? 'GitHub: no user configured in Barra' : 'GitHub: sin usuario configurado en Barra');
  } else if (githubError) {
    lines.push(en
      ? `GitHub (${user}): could not fetch activity (${githubError})`
      : `GitHub (${user}): no se pudo consultar la actividad (${githubError})`);
  } else if (!githubEvents?.length) {
    lines.push(en ? `GitHub (${user}): no recent activity` : `GitHub (${user}): sin actividad reciente`);
  } else {
    const parts = githubEvents.slice(0, 3).map(ev => {
      const label = githubLabel ? githubLabel(ev.type) : ev.type;
      // Solo el nombre del repo: «Barra» suena humano, «70ngas/Barra» no.
      const repo = (ev.repo?.name || '?').split('/').pop();
      const repoUrl = ev.repo?.name ? ` (https://github.com/${ev.repo.name})` : '';
      const when = fmtRelativePast(ev.created_at, now, en);
      return when ? `${label} en ${repo}${repoUrl}, ${when}` : `${label} en ${repo}${repoUrl}`;
    });
    lines.push(en ? `GitHub (${user}): ${parts.join('; ')}` : `GitHub (${user}): ${parts.join('; ')}`);
  }

  // Pomodoro: modo, estado y tiempo restante real (endsAt manda si corre).
  if (pomodoro) {
    const mode = pomodoro.mode === 'break' ? (en ? 'break' : 'descanso') : (en ? 'focus' : 'enfoque');
    const remaining = pomodoro.running && pomodoro.endsAt
      ? Math.max(0, (pomodoro.endsAt - now.getTime()) / 1000)
      : (pomodoro.remaining || 0);
    const state = pomodoro.running ? (en ? 'running' : 'en marcha') : (en ? 'paused' : 'en pausa');
    lines.push(en
      ? `Pomodoro: ${mode}, ${state}, ${fmtCountdown(remaining)} left`
      : `Pomodoro: ${mode}, ${state}, quedan ${fmtCountdown(remaining)}`);
  }

  // Cuotas IA: solo los campos que el proveedor sí devuelve.
  const limitParts = [];
  if (aiLimits?.requests_remaining != null) {
    limitParts.push(en
      ? `${aiLimits.requests_remaining}/${aiLimits.requests_limit ?? '?'} requests`
      : `${aiLimits.requests_remaining}/${aiLimits.requests_limit ?? '?'} peticiones`);
  }
  if (aiLimits?.tokens_remaining != null) {
    limitParts.push(en
      ? `${aiLimits.tokens_remaining}/${aiLimits.tokens_limit ?? '?'} tokens`
      : `${aiLimits.tokens_remaining}/${aiLimits.tokens_limit ?? '?'} tokens`);
  }
  lines.push(limitParts.length
    ? (en ? `AI limits: ${limitParts.join(', ')}` : `Cuotas IA: ${limitParts.join(', ')}`)
    : (en ? 'AI limits: no data available' : 'Cuotas IA: sin datos disponibles'));

  // Próximos eventos: la lista mezclada de la interfaz (locales + iCal).
  const evs = (upcomingEvents || []).slice(0, 3);
  if (evs.length) {
    const parts = evs.map(ev => {
      const when = fmtRelativeFuture(ev.start, now, en);
      const src = ev.source === 'Google iCal' ? ' iCal' : '';
      return when ? `${ev.title || '?'} (${when}${src})` : `${ev.title || '?'}`;
    });
    lines.push(en ? `Upcoming events (includes iCal): ${parts.join('; ')}` : `Próximos eventos (incluye iCal): ${parts.join('; ')}`);
  } else {
    lines.push(en ? 'Upcoming events (includes iCal): none' : 'Próximos eventos (incluye iCal): ninguno');
  }

  // Clima completo ya descargado por el módulo (no solo la temperatura).
  if (weather?.error) {
    lines.push(en
      ? `Weather: unavailable (${weather.error})`
      : `Clima: sin datos (${weather.error === 'notfound' ? 'ciudad no encontrada' : 'sin conexión'})`);
  } else if (weather && weather.temp != null) {
    const bits = [];
    // weather.desc viene siempre en español del hook: en inglés se
    // describe desde el código, como hace el panel Clima.
    const desc = en ? describeCodeEn(weather.code) : weather.desc;
    if (desc) bits.push(desc);
    // «grados» con letras: con el símbolo ° la voz leía «segundo grado».
    if (weather.max != null && weather.min != null) {
      bits.push(en
        ? `high ${weather.max} degrees, low ${weather.min} degrees`
        : `máxima de ${weather.max} grados, mínima de ${weather.min} grados`);
    }
    if (weather.humidity != null) bits.push(en ? `humidity ${weather.humidity} percent` : `humedad del ${weather.humidity} por ciento`);
    if (weather.wind != null) bits.push(en ? `wind ${weather.wind} kilometres per hour` : `viento de ${weather.wind} kilómetros por hora`);
    if (weather.rainProb != null) bits.push(en ? `rain probability ${weather.rainProb} percent` : `probabilidad de lluvia del ${weather.rainProb} por ciento`);
    const place = weather.city ? ` (${weather.city})` : '';
    lines.push(en
      ? `Current weather, only for${place}: ${weather.temp} degrees, ${bits.join(', ')}`
      : `Clima ahora, solo en${place}: ${weather.temp} grados, ${bits.join(', ')}`);
  }

  return lines.join('\n');
}

