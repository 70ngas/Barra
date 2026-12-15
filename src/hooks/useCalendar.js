import { useState, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { load, save, scheduleNotice, clearNotice, getUpcomingEvents, norm } from '../utils/helpers';

export function useCalendar(now, lang = 'es', enabled = true) {
  const en = lang === 'en';
  const [calConfig, setCalConfig] = useState({ ics_url: '' });
  const [realEvent, setRealEvent] = useState(null);
  const [localEvents, setLocalEvents] = useState(() => load('local_events', []));

  const suppressSaveRef = useRef(false);
  const backendReadyRef = useRef(false);

  // La app mezcla los datos al arrancar y avisa aquí con la lista definitiva.
  // Desde ese momento el backend manda y se guarda allí en cada cambio.
  useEffect(() => {
    const replace = e => {
      const list = Array.isArray(e?.detail) ? e.detail : [];
      suppressSaveRef.current = true;
      backendReadyRef.current = true;
      setLocalEvents(list);
    };
    window.addEventListener('barra-events-replace', replace);
    return () => window.removeEventListener('barra-events-replace', replace);
  }, []);

  useEffect(() => {
    invoke('load_calendar_config')
      .then(cfg => setCalConfig(cfg || { ics_url: '' }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const loadEv = () => invoke('get_next_event').then(setRealEvent).catch(() => setRealEvent(null));
    loadEv();
    const h = setInterval(loadEv, 5 * 60 * 1000);
    return () => clearInterval(h);
  }, [calConfig.ics_url, enabled]);

  useEffect(() => {
    if (suppressSaveRef.current) { suppressSaveRef.current = false; return; }
    save('local_events', localEvents);
    if (backendReadyRef.current) {
      invoke('save_events', { events: localEvents }).catch(() => {});
    }
    localEvents.forEach(ev => {
      if (!ev.start) return;
      scheduleNotice('le:' + ev.id, ev.start, en ? 'Event in 1 hour' : 'Evento en 1 hora', ev.title);
    });
  }, [localEvents, en]);

  useEffect(() => {
    if (realEvent?.start) {
      scheduleNotice('e:' + realEvent.title + ':' + realEvent.start, realEvent.start, en ? 'Event in 1 hour' : 'Evento en 1 hora', realEvent.title);
    }
  }, [realEvent, en]);

  const addLocalEvent = (title, startIso, kind = 'evento') => {
    const d = new Date(startIso);
    const same = [realEvent, ...(localEvents || [])].filter(Boolean).some(ev => {
      const ed = new Date(ev.start);
      return (
        norm(ev.title || '').toLowerCase() === norm(title).toLowerCase() &&
        !isNaN(ed) &&
        Math.abs(ed.getTime() - d.getTime()) < 30 * 60 * 1000
      );
    });
    if (same) return false;
    const ev = { id: Date.now(), title, start: startIso, all_day: false, kind };
    setLocalEvents(prev => [...prev, ev]);
    return true;
  };

  const deleteLocalEvent = id => {
    clearNotice('le:' + id);
    setLocalEvents(prev => prev.filter(ev => ev.id !== id));
  };

  // Corrige el título o la hora de un evento local ya agendado.
  const updateLocalEvent = (id, changes) => {
    if (!id) return false;
    let updated = false;
    setLocalEvents(prev => prev.map(ev => {
      if (ev.id !== id) return ev;
      const next = {
        ...ev,
        ...(typeof changes.title === 'string' && changes.title.trim() ? { title: changes.title.trim() } : {}),
        ...(changes.start ? { start: changes.start } : {})
      };
      if (next.title !== ev.title || next.start !== ev.start) updated = true;
      if (next.start !== ev.start) clearNotice('le:' + ev.id);
      if (next.start) {
        scheduleNotice('le:' + ev.id, next.start, en ? 'Event in 1 hour' : 'Evento en 1 hora', next.title);
      }
      return next;
    }));
    return updated;
  };

  const upcomingEvents = getUpcomingEvents(now, realEvent, localEvents);
  const nextEvent = upcomingEvents[0] || null;

  return {
    calConfig,
    setCalConfig,
    upcomingEvents,
    nextEvent,
    addLocalEvent,
    deleteLocalEvent,
    updateLocalEvent
  };
}
