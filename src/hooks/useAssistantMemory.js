import { useCallback } from 'react';
import { load, save, clockParts } from '../utils/helpers';

const KEY = 'assistant_memory';
const defaults = { name: '', lastGreeting: '' };

export function useAssistantMemory(lang = 'es') {
  const memory = load(KEY, defaults);
  const en = lang === 'en';

  const setName = useCallback(name => {
    const m = load(KEY, defaults);
    m.name = String(name || '').trim();
    save(KEY, m);
    return m.name;
  }, []);

  const remember = useCallback(fact => {
    const m = load(KEY, defaults);
    m.lastFact = String(fact || '').trim();
    save(KEY, m);
  }, []);

  const greeting = useCallback((nextEvent, tasks) => {
    const c = clockParts(new Date());
    const hour = new Date().getHours();
    const m = load(KEY, defaults);
    const name = m.name ? `, ${m.name}` : '';
    const part = hour < 12 ? (en ? 'Good morning' : 'Buenos días')
      : hour < 20 ? (en ? 'Good afternoon' : 'Buenas tardes')
      : (en ? 'Good evening' : 'Buenas noches');
    const pend = tasks.filter(t => !t.done).length;
    const ev = nextEvent?.title;
    let text = `${part}${name}.`;
    if (pend) text += en ? ` You have ${pend} pending task(s).` : ` Tienes ${pend} tarea(s) pendiente(s).`;
    else text += en ? ' No pending tasks.' : ' Sin tareas pendientes.';
    if (ev) text += en ? ` Next: ${ev}.` : ` Próximo: ${ev}.`;
    return text;
  }, [en]);

  return { memory, setName, remember, greeting };
}
