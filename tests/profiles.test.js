import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeProfile } from '../src/utils/profileSanitize.js';

// Un perfil de la barra es solo aspecto: nunca debe arrastrar datos personales.

test('los perfiles solo conservan id, etiqueta y widgets', () => {
  const perfil = sanitizeProfile({
    id: 'actual',
    label: 'Actual',
    widgets: ['asistente', 'clima'],
    api_key: 'secreto',
    base_url: 'https://ejemplo.invalid/v1',
    weather_city: 'Una ciudad',
    city: 'Otra ciudad'
  });
  assert.deepEqual(perfil, {
    id: 'actual',
    label: 'Actual',
    widgets: ['asistente', 'clima']
  });
  assert.equal(JSON.stringify(perfil).includes('secreto'), false);
  assert.equal(JSON.stringify(perfil).includes('https://'), false);
  assert.equal(JSON.stringify(perfil).includes('ciudad'), false);
});

test('un perfil corrupto o no objeto se descarta', () => {
  assert.equal(sanitizeProfile(null), null);
  assert.equal(sanitizeProfile('trabajo'), null);
  assert.deepEqual(sanitizeProfile({ widgets: [1, null, 'clima'] }).widgets, ['clima']);
});
