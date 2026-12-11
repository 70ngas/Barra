/**
 * Contexto de módulos para Wen: lo que la interfaz ya sabe (GitHub,
 * Pomodoro, cuotas IA, eventos —incluidos los de iCal— y clima actual)
 * y el backend no ve. Viaja en cada mensaje y Wen lo usa como verdad en
 * vez de inventar datos de módulos a los que no tenía acceso.
 */

const pad2 = n => String(n).padStart(2, '0');

function fmtDateTime(value) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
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
    const parts = githubEvents.slice(0, 5).map(ev => {
      const label = githubLabel ? githubLabel(ev.type) : ev.type;
      const repo = ev.repo?.name || '?';
      const when = fmtDateTime(ev.created_at);
      return when ? `${label} en ${repo} (${when})` : `${label} en ${repo}`;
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
      const when = fmtDateTime(ev.start);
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
    if (weather.desc) bits.push(weather.desc);
    if (weather.max != null && weather.min != null) {
      bits.push(en ? `high ${weather.max}°, low ${weather.min}°` : `máx ${weather.max}°, mín ${weather.min}°`);
    }
    if (weather.humidity != null) bits.push(en ? `humidity ${weather.humidity}%` : `humedad ${weather.humidity}%`);
    if (weather.wind != null) bits.push(en ? `wind ${weather.wind} km/h` : `viento ${weather.wind} km/h`);
    if (weather.rainProb != null) bits.push(en ? `rain probability ${weather.rainProb}%` : `probabilidad de lluvia ${weather.rainProb}%`);
    const place = weather.city ? ` (${weather.city})` : '';
    lines.push(en
      ? `Current weather${place}: ${weather.temp}°, ${bits.join(', ')}`
      : `Clima ahora${place}: ${weather.temp}°, ${bits.join(', ')}`);
  }

  return lines.join('\n');
}

