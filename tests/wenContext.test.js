import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModuleContext } from '../src/utils/wenContext.js';

const NOW = new Date('2026-12-11T14:00:00');

test('incluye la actividad real de GitHub con repo y fecha', () => {
  const ctx = buildModuleContext({
    now: NOW,
    githubUser: '70ngas',
    githubEvents: [
      { type: 'PushEvent', repo: { name: '70ngas/Barra' }, created_at: '2026-12-11T12:30:00Z' },
    ],
    githubLabel: t => ({ PushEvent: 'push' }[t] || t),
  });
  assert.match(ctx, /GitHub \(70ngas\): push en Barra/);
});

test('sin usuario de GitHub lo dice en vez de inventar', () => {
  const ctx = buildModuleContext({ now: NOW });
  assert.match(ctx, /GitHub: sin usuario configurado/);
  assert.match(ctx, /Cuotas IA: sin datos disponibles/);
});

test('pomodoro en marcha descuenta desde endsAt, no desde remaining', () => {
  const ctx = buildModuleContext({
    now: NOW,
    pomodoro: { mode: 'focus', remaining: 1500, running: true, endsAt: NOW.getTime() + 10 * 60 * 1000 },
  });
  assert.match(ctx, /Pomodoro: enfoque, en marcha, quedan 10:00/);
});

test('el clima lleva los datos completos del módulo, no solo la temperatura', () => {
  const ctx = buildModuleContext({
    now: NOW,
    weather: {
      city: 'Madrid', temp: 12, desc: 'Despejado', max: 18, min: 6,
      humidity: 55, wind: 14, rainProb: 10,
    },
  });
  assert.match(ctx, /Clima ahora, solo en \(Madrid\): 12 grados, Despejado, máxima de 18 grados, mínima de 6 grados, humedad del 55 por ciento, viento de 14 kilómetros por hora, probabilidad de lluvia del 10 por ciento/);
});

test('cuotas y eventos con iCal quedan resumidos', () => {
  const ctx = buildModuleContext({
    now: NOW,
    aiLimits: { requests_remaining: 8, requests_limit: 10, tokens_remaining: null },
    upcomingEvents: [
      { title: 'Dentista', start: '2026-12-12T09:30:00', source: 'Google iCal' },
    ],
  });
  assert.match(ctx, /Cuotas IA: 8\/10 peticiones/);
  assert.match(ctx, /Próximos eventos \(incluye iCal\): Dentista \(mañana a las 09:30 iCal\)/);
});

test('in English the whole context is English, weather included', () => {
  const ctx = buildModuleContext({
    lang: 'en',
    now: NOW,
    weather: {
      city: 'Madrid', temp: 12, code: 0, desc: 'Despejado', max: 18, min: 6,
      humidity: 55, wind: 14, rainProb: 10,
    },
  });
  assert.match(ctx, /Current weather, only for \(Madrid\): 12 degrees, Clear, high 18 degrees, low 6 degrees, humidity 55 percent, wind 14 kilometres per hour, rain probability 10 percent/);
  assert.doesNotMatch(ctx, /Despejado|grados|humedad|viento|lluvia/);
});
