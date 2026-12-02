import test from 'node:test';
import assert from 'node:assert/strict';
import { describeWeather } from '../src/hooks/useWeather.js';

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
