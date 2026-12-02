import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { cancel } from '@tauri-apps/plugin-notification';
import { load, save, notifId, scheduleNotice, getUpcomingEvents, norm } from '../utils/helpers';

export function useCalendar(now, lang = 'es') {
  const en = lang === 'en';
  const [calConfig, setCalConfig] = useState({ ics_url: '' });
  const [realEvent, setRealEvent] = useState(null);
  const [localEvents, setLocalEvents] = useState(() => load('local_events', []));

  useEffect(() => {
    invoke('load_calendar_config')
      .then(cfg => setCalConfig(cfg || { ics_url: '' }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const loadEv = () => invoke('get_next_event').then(setRealEvent).catch(() => setRealEvent(null));
    loadEv();
    const h = setInterval(loadEv, 5 * 60 * 1000);
    return () => clearInterval(h);
  }, [calConfig.ics_url]);

  useEffect(() => {
    save('local_events', localEvents);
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

  const addLocalEvent = (title, startIso) => {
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
    const ev = { id: Date.now(), title, start: startIso, all_day: false };
    setLocalEvents(prev => [...prev, ev]);
    return true;
  };

  const deleteLocalEvent = id => {
    cancel(notifId('le:' + id)).catch(() => {});
    setLocalEvents(prev => prev.filter(ev => ev.id !== id));
  };

  const upcomingEvents = getUpcomingEvents(now, realEvent, localEvents);
  const nextEvent = upcomingEvents[0] || null;

  return {
    calConfig,
    setCalConfig,
    upcomingEvents,
    nextEvent,
    addLocalEvent,
    deleteLocalEvent
  };
}
