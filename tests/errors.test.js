import test from 'node:test';
import assert from 'node:assert/strict';
import { localizeError, spokenApiError } from '../src/utils/errors.js';

test('localizeError traduce los errores conocidos del backend', () => {
  assert.equal(localizeError('Falta la clave de la API', 'en'), 'API key missing');
  assert.equal(localizeError('Guarda primero la clave y la URL base', 'en'), 'Save the API key and base URL first');
  assert.equal(localizeError('API devolvió 500: boom', 'en'), 'API returned 500: boom');
  assert.equal(localizeError('API devolvió 404', 'en'), 'API returned 404');
  assert.equal(
    localizeError("El modelo de voz 'whisper' no existe en https://api.test", 'en'),
    "Voice model 'whisper' does not exist at https://api.test"
  );
});

test('localizeError respeta el español y generaliza lo desconocido en inglés', () => {
  assert.equal(localizeError('Falta la clave de la API', 'es'), 'Falta la clave de la API');
  assert.equal(localizeError('algo raro', 'en'), 'Unexpected error. Check the settings and try again.');
  assert.equal(localizeError('', 'en'), '');
  assert.equal(localizeError(undefined, 'en'), '');
});

test('spokenApiError nunca lee el error crudo y habla en el idioma de la barra', () => {
  const es = spokenApiError('API devolvió 404: model meta/muse-ember not found', 'es');
  assert.match(es, /Ajustes/);
  assert.doesNotMatch(es, /404|meta\/muse-ember|not found/i);
  const en = spokenApiError('API returned 401: invalid api key', 'en');
  assert.match(en, /API key in Settings/);
  assert.doesNotMatch(en, /401|invalid api key/i);
  assert.match(spokenApiError('request timed out', 'es'), /modelo más rápido/);
  assert.match(spokenApiError('insufficient quota', 'en'), /balance or quota/);
});
