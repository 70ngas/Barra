import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findEventByTitle, eventEditCommand } from '../src/utils/events.js';

const events = [
  { id: 1, title: 'Renovar Darde', start: '2027-03-10T10:00:00.000Z' },
  { id: 2, title: 'Dentista', start: '2026-12-10T10:30:00.000Z' }
];

test('busca eventos por título parecido, con acentos y sin exigir exactitud', () => {
  assert.equal(findEventByTitle(events, 'renovar darde')?.id, 1);
  assert.equal(findEventByTitle(events, 'RENOVAR')?.id, 1);
  assert.equal(findEventByTitle(events, 'dentista')?.id, 2);
  assert.equal(findEventByTitle(events, 'peluquero'), null);
});

test('entiende cambiar el título de un evento', () => {
  const cmd = eventEditCommand('cambia renovar darde a Renovar Dardo');
  assert.equal(cmd.action, 'update');
  assert.equal(findEventByTitle(events, cmd.title)?.id, 1);
  assert.equal(cmd.value, 'Renovar Dardo');
  assert.equal(cmd.start, null);
});

test('entiende mover un evento a otra hora', () => {
  const cmd = eventEditCommand('mover dentista a las 12:30');
  assert.equal(cmd.action, 'update');
  assert.equal(findEventByTitle(events, cmd.title)?.id, 2);
  assert.ok(cmd.start);
});

test('entiende borrar un evento', () => {
  const cmd = eventEditCommand('borra el evento dentista');
  assert.equal(cmd.action, 'delete');
  assert.equal(findEventByTitle(events, cmd.title)?.id, 2);
});

test('entiende el cambio dictado por voz, con relleno y punto final', () => {
  const cmd = eventEditCommand('Cambiarle la letra al evento de Renovar Darde por Renovar Dardo.');
  assert.equal(cmd.action, 'update');
  assert.equal(findEventByTitle(events, cmd.title)?.id, 1);
  assert.equal(cmd.value, 'Renovar Dardo');
});

test('entiende mover dictado por voz', () => {
  const cmd = eventEditCommand('Mueve la cita del dentista a las 12:30.');
  assert.equal(cmd.action, 'update');
  assert.equal(findEventByTitle(events, cmd.title)?.id, 2);
  assert.ok(cmd.start);
});

test('entiende borrar aunque el verbo no empiece la frase', () => {
  const cmd = eventEditCommand('Bien genial, puedes eliminar ese evento por favor.');
  assert.equal(cmd.action, 'delete');
  assert.equal(findEventByTitle(events, cmd.title)?.id, 1);
  const cmd2 = eventEditCommand('necesito que elimine ese evento');
  assert.equal(cmd2.action, 'delete');
  assert.equal(findEventByTitle(events, cmd2.title)?.id, 1);
});

test('una frase normal no se interpreta como comando de evento', () => {
  assert.equal(eventEditCommand('Hola Wen, qué tal estás?'), null);
  assert.equal(eventEditCommand('agendar dentista mañana a las 10:30'), null);
});
