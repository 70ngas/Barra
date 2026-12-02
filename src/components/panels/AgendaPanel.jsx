import React, { useState } from 'react';
import { CalendarClock, Trash2 } from 'lucide-react';
import { eventInfo } from '../../utils/helpers';

export default function AgendaPanel({ now, upcomingEvents, onAddLocalEvent, onDeleteLocalEvent, lang }) {
  const en = lang === 'en';
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const next = upcomingEvents[0];
  const e = eventInfo(now, next);

  const add = () => {
    if (!title.trim() || !start) return;
    const d = new Date(start);
    if (isNaN(d)) return;
    onAddLocalEvent(title.trim(), d.toISOString());
    setTitle('');
    setStart('');
  };

  return (
    <>
      <h3>
        <CalendarClock size={18} color="var(--accent)" /> {en ? 'Events' : 'Eventos'}
      </h3>
      <div className="sub">{e.empty ? (en ? 'Local and iCal calendar' : 'Calendario local e iCal') : `${en ? 'Next event' : 'Próximo evento'} · ${e.source}`}</div>
      {e.empty && <div className="eventTitle">{en ? 'No upcoming events' : 'No hay próximos eventos'}</div>}

      {upcomingEvents.length > 0 && (
        <div style={{ marginTop: 10, marginBottom: 12 }}>
          {upcomingEvents.map((ev, i) => {
            const d = new Date(ev.start);
            const dateLabel = isNaN(d) ? '' : d.toLocaleString(en ? 'en-GB' : 'es-ES', { dateStyle: 'short', timeStyle: 'short' });
            return (
              <div key={ev.id || i} className="task" style={{ padding: '5px 6px' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {ev.title}
                  </div>
                  <small style={{ color: 'var(--muted)', fontSize: 11 }}>
                    {dateLabel} · {ev.source}{i === 0 ? (en ? ' · next' : ' · próximo') : ''}
                  </small>
                </div>
                {ev.isLocal && (
                  <button onClick={() => onDeleteLocalEvent(ev.id)} title={en ? 'Delete event' : 'Eliminar evento'} aria-label={en ? 'Delete event' : 'Eliminar evento'}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <input
        type="text"
        value={title}
        placeholder={en ? 'New event or appointment' : 'Nuevo evento o cita'}
        aria-label={en ? 'New event or appointment' : 'Nuevo evento o cita'}
        style={{ marginTop: 6, width: '100%' }}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') add();
        }}
      />
      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
        <input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} style={{ flex: 1, minWidth: 0 }} aria-label={en ? 'Start' : 'Inicio'} />
        <button className="btn" onClick={add}>
          {en ? 'Schedule' : 'Agendar'}
        </button>
      </div>
    </>
  );
}
