import test from 'node:test';
import assert from 'node:assert/strict';
import { proactiveNotices, isQuietHour } from '../src/utils/proactive.js';

const at = iso => new Date(iso);
const seen = { lastDaily: '2026-12-01', lastNoDate: '2026-12-01', lastLimits: '' };

test('resumen diario una vez al día después de las 8', () => {
  const tasks = [{ t: 'llamar', done: false, due: '2026-12-01T10:00' }];
  const first = proactiveNotices({ now: at('2026-12-01T09:00:00'), tasks });
  assert.equal(first.notices.length, 1);
  assert.equal(first.notices[0].title, 'Barra · tu día');
  assert.match(first.notices[0].body, /1 tarea\(s\) pendiente/);

  const second = proactiveNotices({ now: at('2026-12-01T10:00:00'), tasks, state: first.state });
  assert.equal(second.notices.length, 0);
});

test('no emite el resumen antes de las 8', () => {
  const { notices, state } = proactiveNotices({ now: at('2026-12-01T07:59:00'), tasks: [] });
  assert.equal(notices.length, 0);
  assert.ok(!state.lastDaily);
});

test('recordatorio de tareas sin fecha una vez al día', () => {
  const tasks = [{ t: 'comprar', done: false }];
  const first = proactiveNotices({ now: at('2026-12-01T09:00:00'), tasks });
  const undated = first.notices.find(n => n.title.includes('sin fecha'));
  assert.ok(undated);
  assert.match(undated.body, /comprar/);

  const second = proactiveNotices({ now: at('2026-12-01T11:00:00'), tasks, state: first.state });
  assert.equal(second.notices.length, 0);
});

test('aviso de cuota baja solo con 15% o menos y una vez al día', () => {
  const high = proactiveNotices({
    now: at('2026-12-01T09:00:00'), state: seen,
    aiLimits: { requests_remaining: 50, requests_limit: 100 }
  });
  assert.equal(high.notices.length, 0);

  const low = proactiveNotices({
    now: at('2026-12-01T09:00:00'), state: seen,
    aiLimits: { requests_remaining: 10, requests_limit: 100 }
  });
  assert.equal(low.notices.length, 1);
  assert.match(low.notices[0].body, /10 peticiones/);

  const again = proactiveNotices({
    now: at('2026-12-01T10:00:00'), state: low.state,
    aiLimits: { requests_remaining: 9, requests_limit: 100 }
  });
  assert.equal(again.notices.length, 0);
});

test('respeta el idioma inglés', () => {
  const { notices } = proactiveNotices({ now: at('2026-12-01T09:00:00'), tasks: [], lang: 'en' });
  assert.equal(notices[0].title, 'Barra · your day');
  assert.match(notices[0].body, /No pending tasks/);
});

test('no muta el estado recibido', () => {
  const state = { lastDaily: '', lastNoDate: '', lastLimits: '' };
  proactiveNotices({ now: at('2026-12-01T09:00:00'), tasks: [], state });
  assert.deepEqual(state, { lastDaily: '', lastNoDate: '', lastLimits: '' });
});

test('tolera estado y datos corruptos', () => {
  const { notices, state } = proactiveNotices({
    now: at('2026-12-01T09:00:00'), tasks: [null, { done: false }], state: null
  });
  assert.ok(Array.isArray(notices));
  assert.equal(state.lastDaily, '2026-12-01');
});

test('aviso de lluvia ligado a un evento, solo una vez al día', () => {
  const base = {
    now: at('2026-12-01T09:00:00'),
    tasks: [],
    events: [{ title: 'Dentista', start: '2026-12-01T12:00:00' }],
    state: { lastDaily: '2026-12-01', lastNoDate: '2026-12-01' }
  };
  const wet = proactiveNotices({ ...base, weather: { code: 61 } });
  const umbrella = wet.notices.find(n => n.title.includes('tiempo'));
  assert.ok(umbrella);
  assert.match(umbrella.body, /paraguas/);
  assert.match(umbrella.body, /Dentista/);

  const again = proactiveNotices({ ...base, weather: { code: 61 }, state: wet.state });
  assert.equal(again.notices.length, 0);

  const dry = proactiveNotices({ ...base, weather: { code: 0 } });
  assert.equal(dry.notices.some(n => n.title.includes('tiempo')), false);

  const noEvent = proactiveNotices({ ...base, events: [], weather: { rainProb: 90 } });
  assert.equal(noEvent.notices.length, 0);
});

test('horas de silencio encolan los avisos y los entregan al terminar', () => {
  const quiet = { enabled: true, start: '22:00', end: '08:00' };
  const night = proactiveNotices({
    now: at('2026-12-01T23:00:00'), tasks: [], quiet, state: {}
  });
  assert.equal(night.notices.length, 0);
  assert.equal(night.held, true);
  assert.equal(night.state.queue.length, 1);

  const stillNight = proactiveNotices({
    now: at('2026-12-01T23:30:00'), tasks: [], quiet, state: night.state
  });
  assert.equal(stillNight.state.queue.length, 1);

  const morning = proactiveNotices({
    now: at('2026-12-01T09:00:00'), tasks: [], quiet, state: stillNight.state
  });
  assert.equal(morning.notices.length, 1);
  assert.equal(morning.state.queue.length, 0);
  assert.equal(morning.held, false);
});

test('isQuietHour respeta franjas diurnas y desactivadas', () => {
  const day = { enabled: true, start: '13:00', end: '14:00' };
  assert.equal(isQuietHour(at('2026-12-01T13:30:00'), day), true);
  assert.equal(isQuietHour(at('2026-12-01T12:59:00'), day), false);
  assert.equal(isQuietHour(at('2026-12-01T13:30:00'), { ...day, enabled: false }), false);
  assert.equal(isQuietHour(at('2026-12-01T13:30:00'), { enabled: true, start: '', end: '' }), false);
});
