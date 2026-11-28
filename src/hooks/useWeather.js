import { useState, useEffect } from 'react';
import { load, save } from '../utils/helpers';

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

export function useWeather() {
  const [city, setCityState] = useState(() => load('weather_city', 'Madrid'));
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
    const h = setInterval(() => setRefresh(r => r + 1), 10 * 60 * 1000);
    return () => clearInterval(h);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let place = coords;
        if (!place || place.name.toLowerCase() !== city.toLowerCase()) {
          const geo = await fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=es&format=json`
          );
          const geoJson = await geo.json();
          const found = geoJson.results?.[0];
          if (!found) {
            if (alive) setWeather({ error: 'Ciudad no encontrada' });
            return;
          }
          place = { lat: found.latitude, lon: found.longitude, name: city };
          setCoords(place);
          save('weather_coords', place);
        }
        const response = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
            '&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m' +
            '&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1'
        );
        const data = await response.json();
        if (!alive) return;
        setWeather({
          city,
          temp: Math.round(data.current.temperature_2m),
          code: data.current.weather_code,
          desc: describe(data.current.weather_code),
          humidity: Math.round(data.current.relative_humidity_2m),
          wind: Math.round(data.current.wind_speed_10m),
          max: Math.round(data.daily.temperature_2m_max[0]),
          min: Math.round(data.daily.temperature_2m_min[0])
        });
      } catch {
        if (alive) setWeather({ error: 'Sin conexión con Open-Meteo' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [city, coords, refresh]);

  return { city, setCity, weather };
}
