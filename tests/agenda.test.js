import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgendaItems, parseResetDate } from '../src/utils/agenda.js';

const now = new Date('2026-12-03T09:00:00');

test('parseResetDate interpreta duraciones de cabecera HTTP', () => {
  assert.equal(parseResetDate('1m30s', now).getTime(), now.getTime() + 90000);
  assert.equal(parseResetDate('2h', now).getTime(), now.getTime() + 7200000);
  assert.equal(parseResetDate('', now), null);
  assert.equal(parseResetDate('sin dato', now), null);
});

test('buildAgendaItems mezcla eventos, tareas y cuota IA ordenados por fecha', () => {
  const items = buildAgendaItems({
    now,
    events: [
      { id: 1, title: 'Dentista', start: '2026-12-03T18:00:00', source: 'Google iCal' },
      { id: 2, title: 'Netflix', start: '2026-12-05T10:00:00', kind: 'renovacion', isLocal: true }
    ],
    tasks: [
      { t: 'Comprar pan', due: '2026-12-03T12:00:00', done: false },
      { t: 'Hecha', due: '2026-12-03T11:00:00', done: true }
    ],
    aiLimits: { reset_requests: '45m' }
  });

  assert.deepEqual(items.map(i => i.title), [
    'Renovación de cuota IA', 'Comprar pan', 'Dentista', 'Netflix'
  ]);
  assert.equal(items[0].kind, 'cuota');
  assert.equal(items[3].label, 'Renovación');
  assert.equal(items[3].isLocal, true);
});

test('buildAgendaItems tolera datos corruptos y fechas pasadas', () => {
  const items = buildAgendaItems({
    now,
    events: [null, { title: 'Roto' }, { title: 'Ayer', start: '2026-12-01T10:00:00' }],
    tasks: [null, { t: 'Sin fecha' }],
    lang: 'en'
  });
  assert.deepEqual(items, []);
});
