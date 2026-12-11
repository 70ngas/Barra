import { norm, parseTaskTime } from './helpers.js';

// Una sola forma de entender agendar, cambiar y borrar eventos locales.
// Busca por título parecido, sin exigir que coincida letra por letra.
export const findEventByTitle = (events, text) => {
  const target = norm(String(text || '').trim()).toLowerCase();
  if (!target) return null;
  if (target === '*') return events[0] || null;
  return events.find(ev => {
    if (ev.id == null) return false;
    const title = norm(ev.title || '').toLowerCase();
    return title === target || title.includes(target) || target.includes(title);
  }) || null;
};

// La voz añade signos y palabras de relleno: "cambiarle la letra al evento de X por Y."
const clean = s => norm(String(s || '').toLowerCase().trim())
  .replace(/[.,;:!?¿¡"]/g, ' ')
  .replace(/\s+/g, ' ').trim();

// El verbo puede ir en cualquier parte: "puedes eliminar ese evento, por favor".
const findVerb = (s, list) => {
  const m = s.match(new RegExp(`(?:${list})\\b\\s*(?:me\\s+)?(?:el\\s+|la\\s+|le\\s+)?(?:evento\\s+|cita\\s+|eventos\\s+)?(?:de\\s+|del\\s+)?(.+)$`, 'i'));
  return m ? m[1].trim() : '';
};

export const eventEditCommand = text => {
  const s = clean(text);
  const raw = String(text || '').trim().replace(/[.,;:!?¿¡"]/g, ' ').trim();
  const delTitle = findVerb(s, 'borra|borre|borrar|elimina|elimine|eliminar|quita|quite|quitar|cancela|cancele|cancelar|suprime|suprimir|saca');
  if (delTitle) {
    return { action: 'delete', title: /^(?:este|esta|ese|esa|el|la|mi|un|una)\b/.test(delTitle) ? '*' : delTitle };
  }

  const edit = s.match(/(?:cambia|cambiar|cambiarle|corrige|corregir|editar|edita|pon|poner|renombra|renombrar|mueve|mover|ajusta|ajustar)\b\s*(?:me\s+)?(?:la\s+|el\s+|le\s+)?(?:titulo|letra|hora|fecha|nombre|evento|cita)?\s*(?:del\s+|de\s+|al\s+|a\s+)?(.+?)\s+(?:a|por|como|dice)\s+(.+)$/i);
  if (edit) {
    const title = edit[1].replace(/^(?:la\s+|el\s+)?(?:evento|cita)\s+(?:de\s+|del\s+)?/, '').trim();
    // Recupera el valor del texto original para conservar mayúsculas y acentos.
    const tail = raw.toLowerCase().trim();
    const i = tail.indexOf(edit[2]);
    const value = i >= 0 ? raw.trim().slice(i, i + edit[2].length).trim() : edit[2].trim();
    const start = parseTaskTime(value);
    return { action: 'update', title: /^(?:este|esa|ese|el|la|mi)\b/.test(title) ? '*' : title, value, start };
  }
  return null;
};
