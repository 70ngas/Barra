import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pad, fmtTime, speakTime, speechText, splitSentences, sentenceVoice, norm, isScheduleRequest, taskLabel, notifId, findApp,
  parseTaskTime, stripTaskTime, eventInfo, getUpcomingEvents,
  respond, clockParts, weatherCityFrom, dueNotices
} from '../src/utils/helpers.js';

const NOW = new Date('2026-12-01T09:00:00');

test('pad y fmtTime', () => {
  assert.equal(pad(7), '07');
  assert.equal(pad(12), '12');
  assert.equal(fmtTime(1500), '25:00');
  assert.equal(fmtTime(65), '01:05');
});

test('speakTime omite los minutos en punto', () => {
  assert.equal(speakTime(new Date('2026-12-01T10:00:00')), '10');
  assert.equal(speakTime(new Date('2026-12-01T09:00:00')), '9');
  assert.equal(speakTime(new Date('2026-12-01T10:30:00')), '10:30');
  assert.equal(speakTime('fecha rota'), '');
});

test('speechText quita los minutos en punto antes de hablar', () => {
  assert.equal(speechText('Lo agendé a las 10:00.'), 'Lo agendé a las 10.');
  assert.equal(speechText('Lo agendé a las 10 y 0.'), 'Lo agendé a las 10.');
  assert.equal(speechText('Te veo a las 10 y cero'), 'Te veo a las 10');
  assert.equal(speechText('Empezamos a las 10:30'), 'Empezamos a las 10:30');
  assert.equal(speechText('Mira https://barra.app ahora', 'en'), 'Mira link ahora');
  assert.equal(speechText('Mira https://barra.app ahora'), 'Mira enlace ahora');
});

test('isScheduleRequest detecta una cita con fecha aunque no diga «agendar»', () => {
  assert.equal(isScheduleRequest('Sí, es una ecografía el 19 de abril del 27 a las 8 y 40 horas.'), true);
  assert.equal(isScheduleRequest('agendar dentista mañana a las 10'), true);
  assert.equal(isScheduleRequest('¿tengo próximos eventos?'), false);
  assert.equal(isScheduleRequest('Hola Wem, por favor apunta al siguiente evento.'), false);
});

test('norm quita acentos', () => {
  assert.equal(norm('Reunión'), 'Reunion');
  assert.equal(norm('MÚSICA'), 'MUSICA');
});

test('notifId es estable y positivo', () => {
  const a = notifId('tarea:1');
  assert.equal(a, notifId('tarea:1'));
  assert.ok(a > 0 && a < 2147483648);
});

test('dueNotices solo dispara los vencidos y descarta los caducados', () => {
  const now = new Date('2026-12-01T10:00:00').getTime();
  const pending = [
    { key: 'a', at: now - 1000, until: now + 100000, title: 'A' },
    { key: 'b', at: now + 60000, until: now + 200000, title: 'B' },
    { key: 'c', at: now - 1000, until: now - 500, title: 'C' }
  ];
  const { due, rest } = dueNotices(pending, now);
  assert.deepEqual(due.map(n => n.key), ['a']);
  assert.deepEqual(rest.map(n => n.key), ['b']);
});

test('dueNotices tolera datos corruptos', () => {
  const { due, rest } = dueNotices(null, Date.now());
  assert.deepEqual(due, []);
  assert.deepEqual(rest, []);
});

test('taskLabel incluye la fecha cuando hay due', () => {
  const plain = taskLabel({ t: 'Comprar pan', due: null });
  assert.equal(plain, 'Comprar pan');
  const dated = taskLabel({ t: 'Comprar pan', due: '2026-12-01T18:00:00Z' });
  assert.match(dated, /Comprar pan \(/);
});

test('findApp coincide por exacto, prefijo y contenido', () => {
  const apps = [
    { name: 'Chrome', path: 'c' },
    { name: 'Visual Studio Code', path: 'v' }
  ];
  assert.equal(findApp('chrome', apps).path, 'c');
  assert.equal(findApp('visual', apps).path, 'v');
  assert.equal(findApp('studio', apps).path, 'v');
  assert.equal(findApp('no existe', apps), null);
});

test('parseTaskTime sin hora explícita devuelve null', () => {
  assert.equal(parseTaskTime('mañana'), null);
  assert.equal(parseTaskTime('recuérdame comprar pan'), null);
});

test('parseTaskTime interpreta hora, mañana y día de la semana', () => {
  const tomorrow = parseTaskTime('dentista mañana a las 10:30');
  assert.ok(tomorrow);
  assert.equal(new Date(tomorrow).getHours(), 10);
  assert.equal(new Date(tomorrow).getMinutes(), 30);

  const weekday = parseTaskTime('reunión viernes a las 9');
  assert.equal(new Date(weekday).getDay(), 5);
});

test('stripTaskTime quita la fecha del texto', () => {
  assert.equal(stripTaskTime('dentista mañana a las 10'), 'dentista');
  assert.equal(stripTaskTime('llamar a Ana el viernes a las 9'), 'llamar a Ana el');
});

test('clockParts', () => {
  assert.equal(clockParts(NOW).time, '9');
});

test('eventInfo sin evento', () => {
  const e = eventInfo(NOW, null);
  assert.equal(e.empty, true);
  assert.equal(e.label, 'Sin eventos');
});

test('eventInfo con evento', () => {
  const ev = { title: 'Caminata', start: '2026-12-01T19:00:00', all_day: false, source: 'Local' };
  const e = eventInfo(NOW, ev);
  assert.equal(e.label, 'Caminata');
  assert.equal(e.hour, '19');
  assert.equal(e.empty, undefined);
});

test('getUpcomingEvents descarta duplicados y ordena', () => {
  const real = { title: 'Caminata', start: '2026-12-01T19:00:00' };
  const locals = [{ id: 1, title: 'caminata', start: '2026-12-01T19:05:00' }];
  const list = getUpcomingEvents(NOW, real, locals);
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'Caminata');
});

test('respond resuelve saludos, hora y resumen; lo demás pasa al agente', () => {
  assert.equal(respond('hola Wen', [], '', NOW, null, null, 'es').local, true);
  assert.equal(respond('hi', [], '', NOW, null, null, 'en').local, true);
  assert.equal(respond('¿qué hora es?', [], '', NOW, null, null, 'es').local, true);
  assert.equal(respond('resumen del día', [], '', NOW, null, null, 'es').local, true);
  assert.equal(respond('explícame la teoría de la relatividad', [], '', NOW, null, null, 'es').local, false);
});

test('respond no hace tareas ni notas: se lo pasa al agente', () => {
  const r = respond('apunta una tarea: comprar pan', [], '', NOW, null, null, 'es');
  assert.equal(r.local, false);
  assert.equal(r.task, undefined);
  assert.equal(r.note, undefined);
  const rEn = respond('add task: dentist tomorrow at 10', [], '', NOW, null, null, 'en');
  assert.equal(rEn.local, false);
  assert.equal(rEn.task, undefined);
});

test('respond no lista tareas pendientes: el agente lo hace', () => {
  const tasks = [{ t: 'Pagar', done: false, due: '2026-12-02T10:00:00Z' }];
  const r = respond('¿qué tengo pendiente?', tasks, '', NOW, null, null, 'es');
  assert.equal(r.local, false);
  assert.doesNotMatch(r.text, /Pagar/);
});

test('weatherCityFrom extrae la ciudad de la pregunta', () => {
  assert.equal(weatherCityFrom('¿Qué tiempo hace en Londres?'), 'Londres');
  assert.equal(weatherCityFrom('dime el clima de Buenos Aires por favor'), 'Buenos Aires');
  assert.equal(weatherCityFrom('temperatura en Nueva York ahora'), 'Nueva York');
  assert.equal(weatherCityFrom('¿qué tiempo hace en Río Cuarto, Córdoba?'), 'Río Cuarto, Córdoba');
  assert.equal(weatherCityFrom('¿qué tiempo hace?'), '');
});

test('weatherCityFrom entiende preguntas en inglés', () => {
  assert.equal(weatherCityFrom('what is the weather in London?'), 'London');
  assert.equal(weatherCityFrom('weather in New York'), 'New York');
});

test('eventInfo en inglés', () => {
  const e = eventInfo(NOW, null, 'en');
  assert.equal(e.empty, true);
  assert.equal(e.label, 'No events');
  assert.equal(e.wait, 'no events');
});

test('getUpcomingEvents ordena por hora de inicio', () => {
  const local = [
    { id: 1, title: 'Tarde', start: '2026-12-01T18:00:00' },
    { id: 2, title: 'Mañana', start: '2026-12-01T10:00:00' }
  ];
  const list = getUpcomingEvents(NOW, null, local);
  assert.deepEqual(list.map(e => e.title), ['Mañana', 'Tarde']);
});

test('respond no añade notas en inglés: se lo pasa al agente', () => {
  const r = respond('add note: buy coffee', [], '', NOW, null, null, 'en');
  assert.equal(r.local, false);
  assert.equal(r.note, undefined);
});

test('splitSentences parte en frases y junta las muy cortas', () => {
  assert.deepEqual(
    splitSentences('Hola, soy Wen. Hoy hace sol en Madrid. ¿Salimos a pasear?'),
    ['Hola, soy Wen. Hoy hace sol en Madrid.', '¿Salimos a pasear?']
  );
  assert.deepEqual(splitSentences('Una sola frase sin punto'), ['Una sola frase sin punto']);
  assert.deepEqual(splitSentences(''), []);
});

test('sentenceVoice ajusta el registro segun la frase', () => {
  assert.equal(sentenceVoice('¿Vienes?').pitch, '+4Hz');
  assert.equal(sentenceVoice('¡Vamos!').rate, '-3%');
  assert.deepEqual(sentenceVoice('Vale.'), {});
  // La entonación se suma sobre el ajuste base, no lo sustituye.
  assert.equal(sentenceVoice('¿Vienes?', { pitch: '+1Hz' }).pitch, '+5Hz');
  assert.equal(sentenceVoice('¿Vienes?', { pitch: '+0Hz' }).pitch, '+4Hz');
  assert.equal(sentenceVoice('¡Vamos!', { rate: '-8%' }).rate, '-11%');
});
