import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickInstalledWidgets } from '../src/utils/installModules.js';

const VALID = ['asistente', 'musica', 'sistema', 'agenda', 'tareas', 'notas'];

test('aplica la selección del instalador en el primer arranque', () => {
  assert.deepEqual(
    pickInstalledWidgets(['agenda', 'tareas'], VALID, { hasSavedWidgets: false, done: false }),
    ['agenda', 'tareas'],
  );
});

test('no pisa los módulos que el usuario ya guardó', () => {
  assert.equal(
    pickInstalledWidgets(['agenda'], VALID, { hasSavedWidgets: true, done: false }),
    null,
  );
});

test('no reaplica la selección una vez aplicada', () => {
  assert.equal(
    pickInstalledWidgets(['agenda'], VALID, { hasSavedWidgets: false, done: true }),
    null,
  );
});

test('descarta ids que ya no existen como módulos', () => {
  assert.deepEqual(
    pickInstalledWidgets(['agenda', 'inexistente'], VALID, { hasSavedWidgets: false, done: false }),
    ['agenda'],
  );
  assert.equal(
    pickInstalledWidgets(['inexistente'], VALID, { hasSavedWidgets: false, done: false }),
    null,
  );
});

test('sin selección del instalador no toca nada', () => {
  assert.equal(pickInstalledWidgets([], VALID, { hasSavedWidgets: false, done: false }), null);
  assert.equal(pickInstalledWidgets(null, VALID, { hasSavedWidgets: false, done: false }), null);
});
