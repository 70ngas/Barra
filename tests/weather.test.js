import test from 'node:test';
import assert from 'node:assert/strict';
import { describeWeather, rainProbability } from '../src/hooks/useWeather.js';

test('describeWeather traduce los códigos en español y en inglés', () => {
  assert.equal(describeWeather(0, 'es'), 'Despejado');
  assert.equal(describeWeather(0, 'en'), 'Clear');
  assert.equal(describeWeather(65, 'es'), 'Lluvia intensa');
  assert.equal(describeWeather(95, 'en'), 'Storm');
});

test('describeWeather usa el texto de reserva para códigos desconocidos', () => {
  assert.equal(describeWeather(999, 'es'), 'Cambio de tiempo');
  assert.equal(describeWeather(999, 'en'), 'Changing weather');
});

test('rainProbability lee las próximas 12 horas y respeta el código actual', () => {
  const now = new Date('2026-12-01T09:00:00');
  const data = {
    current: { weather_code: 0 },
    hourly: {
      time: ['2026-12-01T09:00', '2026-12-01T10:00', '2026-12-01T11:00'],
      precipitation_probability: [10, 60, 20]
    }
  };
  assert.equal(rainProbability(data, now), 60);
  assert.equal(rainProbability({ current: { weather_code: 63 } }, now), 100);
});
