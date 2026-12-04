/** Utilidades puras para el tiempo de pantalla (local, sin envío de datos). */

const pad = n => String(n).padStart(2, '0');

export const localDay = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export function formatDuration(seconds = 0) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours ? `${hours} h ${pad(minutes)} min` : `${minutes} min`;
}

/** Suma segundos al app en primer plano; empieza de cero al cambiar de día. */
export function addUsage(data, app, seconds, date = localDay()) {
  const previous = data && typeof data === 'object' ? data : { date: '', apps: {} };
  const base = previous.date === date ? { ...previous, date } : { date, apps: {} };
  if (!app || !Number.isFinite(seconds) || seconds <= 0) return base;
  const apps = { ...(base.apps || {}) };
  apps[app] = (apps[app] || 0) + seconds;
  return { ...base, apps };
}

export function topApps(data, limit = 3) {
  return Object.entries(data?.apps || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, seconds]) => ({ name, seconds }));
}

export const totalSeconds = data =>
  Object.values(data?.apps || {}).reduce((sum, seconds) => sum + seconds, 0);
