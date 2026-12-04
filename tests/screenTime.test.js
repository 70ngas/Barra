import test from 'node:test';
import assert from 'node:assert/strict';
import { addUsage, formatDuration, topApps, totalSeconds } from '../src/utils/screenTime.js';

test('addUsage acumula por app y reinicia al cambiar de día', () => {
  const first = addUsage({ date: '2026-12-03', apps: {} }, 'chrome.exe', 30, '2026-12-03');
  const second = addUsage(first, 'chrome.exe', 30, '2026-12-03');
  assert.equal(second.apps['chrome.exe'], 60);

  const nextDay = addUsage(second, 'chrome.exe', 30, '2026-12-04');
  assert.deepEqual(nextDay.apps, { 'chrome.exe': 30 });
});

test('addUsage ignora apps vacías y tiempos no válidos', () => {
  const base = { date: '2026-12-03', apps: { 'a.exe': 10 } };
  assert.deepEqual(addUsage(base, '', 30, '2026-12-03'), base);
  assert.deepEqual(addUsage(base, 'b.exe', -5, '2026-12-03'), base);
});

test('formatDuration y topApps resumen el día', () => {
  assert.equal(formatDuration(0), '0 min');
  assert.equal(formatDuration(65), '1 min');
  assert.equal(formatDuration(3660), '1 h 01 min');
  const data = { date: '2026-12-03', apps: { 'a.exe': 10, 'b.exe': 60 } };
  assert.equal(totalSeconds(data), 70);
  assert.deepEqual(topApps(data, 1), [{ name: 'b.exe', seconds: 60 }]);
});
