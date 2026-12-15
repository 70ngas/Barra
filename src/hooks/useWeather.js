import { useState, useEffect } from 'react';
import { load, save } from '../utils/helpers.js';

const DESCRIPTIONS = {
  0: 'Despejado',
  1: 'Parcialmente nublado',
  2: 'Nublado',
  3: 'Muy nublado',
  45: 'Niebla',
  48: 'Niebla',
  51: 'Llovizna',
  53: 'Llovizna',
  55: 'Llovizna intensa',
  61: 'Lluvia',
  63: 'Lluvia',
  65: 'Lluvia intensa',
  71: 'Nieve',
  73: 'Nieve',
  75: 'Nieve intensa',
  80: 'Chubascos',
  81: 'Chubascos',
  82: 'Chubascos fuertes',
  95: 'Tormenta'
};

const describe = code => DESCRIPTIONS[code] || 'Cambio de tiempo';

const DESCRIPTIONS_EN = {
  0: 'Clear',
  1: 'Partly cloudy',
  2: 'Cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Fog',
  51: 'Drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Snow',
  73: 'Snow',
  75: 'Heavy snow',
  80: 'Showers',
  81: 'Showers',
  82: 'Heavy showers',
  95: 'Storm'
};

export const describeWeather = (code, lang = 'es') =>
  lang === 'en' ? (DESCRIPTIONS_EN[code] || 'Changing weather') : describe(code);

const WET_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

const localHourKey = (d = new Date()) => {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`;
};

/** Probabilidad máxima de lluvia en las próximas 12 horas (0-100). */
export function rainProbability(data, now = new Date()) {
  const currentWet = WET_CODES.has(Number(data?.current?.weather_code)) ? 100 : 0;
  const times = data?.hourly?.time;
  const values = data?.hourly?.precipitation_probability;
  if (!Array.isArray(times) || !Array.isArray(values)) return currentWet;
  const from = localHourKey(now);
  const next = times
    .map((time, i) => [String(time).slice(0, 13), Number(values[i])])
    .filter(([time, value]) => time >= from && Number.isFinite(value))
    .slice(0, 12)
    .map(([, value]) => value);
  return Math.max(currentWet, next.length ? Math.max(...next) : 0);
}

// Consulta puntual del clima de cualquier ciudad (para preguntas del asistente).
export async function fetchWeatherFor(name) {
  const geocode = async query => {
    const geo = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=es&format=json`
    );
    const geoJson = await geo.json();
    return geoJson.results?.[0] || null;
  };

  // «Río Cuarto, Córdoba» no geocodifica entero: probamos variantes más cortas.
  const words = name.split(/[\s,]+/).filter(Boolean);
  const candidates = [name, name.split(',')[0]];
  for (let n = words.length - 1; n >= 2; n--) candidates.push(words.slice(0, n).join(' '));

  let found = null;
  for (const candidate of candidates) {
    if (!candidate) continue;
    try { found = await geocode(candidate); } catch { found = null; }
    if (found) break;
  }
  if (!found) return null;
  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${found.latitude}&longitude=${found.longitude}` +
      '&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m' +
      '&hourly=precipitation_probability' +
      '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2'
  );
  const data = await response.json();
  const label = found.country_code && found.country_code !== 'ES' ? `${found.name} (${found.country})` : found.name;
  return {
    city: label,
    temp: Math.round(data.current.temperature_2m),
    code: data.current.weather_code,
    desc: describe(data.current.weather_code),
    humidity: Math.round(data.current.relative_humidity_2m),
    wind: Math.round(data.current.wind_speed_10m),
    max: Math.round(data.daily.temperature_2m_max[0]),
    min: Math.round(data.daily.temperature_2m_min[0]),
    rainProb: rainProbability(data)
  };
}

export function useWeather(enabled = true) {
  const [city, setCityState] = useState(() => load('weather_city', ''));
  const [coords, setCoords] = useState(() => load('weather_coords', null));
  const [weather, setWeather] = useState(null);
  const [refresh, setRefresh] = useState(0);

  const setCity = value => {
    setCityState(value);
    save('weather_city', value);
    setCoords(null);
    save('weather_coords', null);
  };

  useEffect(() => {
    if (!enabled) return;
    const h = setInterval(() => setRefresh(r => r + 1), 10 * 60 * 1000);
    return () => clearInterval(h);
  }, [enabled]);

  useEffect(() => {
    let alive = true;
    if (!enabled) return;
    const name = city.trim();
    if (!name) {
      setWeather(null);
      return;
    }
    (async () => {
      try {
        let place = coords;
        if (!place || place.name.toLowerCase() !== name.toLowerCase()) {
          const geo = await fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=es&format=json`
          );
          const geoJson = await geo.json();
          const found = geoJson.results?.[0];
          if (!found) {
            if (alive) setWeather({ error: 'notfound' });
            return;
          }
          place = { lat: found.latitude, lon: found.longitude, name };
          setCoords(place);
          save('weather_coords', place);
        }
        const response = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
            '&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m' +
            '&hourly=precipitation_probability' +
            '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2'
        );
        const data = await response.json();
        if (!alive) return;
        setWeather({
          city: name,
          temp: Math.round(data.current.temperature_2m),
          code: data.current.weather_code,
          desc: describe(data.current.weather_code),
          humidity: Math.round(data.current.relative_humidity_2m),
          wind: Math.round(data.current.wind_speed_10m),
          max: Math.round(data.daily.temperature_2m_max[0]),
          min: Math.round(data.daily.temperature_2m_min[0]),
          rainProb: rainProbability(data)
        });
      } catch {
        if (alive) setWeather({ error: 'offline' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [city, coords, refresh, enabled]);

  return { city, setCity, weather };
}
