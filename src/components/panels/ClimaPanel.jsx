import React, { useState, useEffect } from 'react';
import { CloudSun } from 'lucide-react';
import { t } from '../../i18n/index.js';
import { describeWeather } from '../../hooks/useWeather.js';

export default function ClimaPanel({ weather, city, onCity, lang }) {
  const L = key => t(lang, key);
  const en = lang === 'en';
  const [value, setValue] = useState(city);
  useEffect(() => setValue(city), [city]);

  return (
    <>
      <h2>
        <CloudSun size={18} color="var(--accent)" /> {L('weather')} {city && <span className="badge">{city}</span>}
      </h2>
      <div className="sub">{en ? 'Open-Meteo · no API key' : 'Open-Meteo · sin clave de API'}</div>
      {weather?.error ? (
        <div className="sub">
          {weather.error === 'notfound'
            ? (en ? 'City not found' : 'Ciudad no encontrada')
            : (en ? 'No connection to Open-Meteo' : 'Sin conexión con Open-Meteo')}
        </div>
      ) : !weather ? (
        <div className="sub">{city ? L('loading') : (en ? 'Type a city to see the weather' : 'Escribe una ciudad para ver el clima')}</div>
      ) : (
        <>
          <div className="clima-main">
            <span className="clima-temp">{weather.temp}°</span>
            <span>
              {describeWeather(weather.code, lang)}
              <small>
                {en ? 'Low' : 'Mín'} {weather.min}° · {en ? 'High' : 'Máx'} {weather.max}°
              </small>
            </span>
          </div>
          <div className="row">
            <span>{en ? 'Humidity' : 'Humedad'}</span>
            <span>{weather.humidity}%</span>
          </div>
          <div className="row">
            <span>{en ? 'Wind' : 'Viento'}</span>
            <span>{weather.wind} km/h</span>
          </div>
        </>
      )}
      <div className="chatbar" style={{ marginTop: 10 }}>
        <input value={value} onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && value.trim()) onCity(value.trim()); }}
          placeholder={en ? 'City' : 'Ciudad'} />
        <button onClick={() => value.trim() && onCity(value.trim())}>{en ? 'Go' : 'Ir'}</button>
      </div>
    </>
  );
}
