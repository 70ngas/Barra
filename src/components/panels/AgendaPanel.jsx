import React, { useState } from 'react';
import { CalendarClock, Trash2 } from 'lucide-react';
import { eventInfo } from '../../utils/helpers';
import DateTimeField from '../DateTimeField.jsx';

// Tipo de fecha: solo es la etiqueta que luego se ve en la lista. La cuota
// IA no se ofrece aqui porque es un aviso interno, no una fecha del usuario.
const KINDS = [
  ['evento', 'Evento', 'Event'],
  ['renovacion', 'Renovación', 'Renewal'],
  ['pago', 'Pago', 'Payout']
];

export default function AgendaPanel({
  now, upcomingEvents, agendaItems = [], onAddLocalEvent, onDeleteLocalEvent, lang
}) {
  const en = lang === 'en';
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [kind, setKind] = useState('evento');
  const [calOpen, setCalOpen] = useState(false);
  const next = upcomingEvents[0];
  const e = eventInfo(now, next);

  const add = () => {
    if (!title.trim() || !start) return;
    const d = new Date(start);
    if (isNaN(d)) return;
    onAddLocalEvent(title.trim(), d.toISOString(), kind);
    setTitle('');
    setStart('');
    setKind('evento');
  };

  return (
    <>
      <h2>
        <CalendarClock size={18} color="var(--accent)" /> {en ? 'Events' : 'Eventos'}
      </h2>
      <div className="sub">{e.empty
        ? (en ? 'Local and iCal calendar' : 'Calendario local e iCal')
        : `${en ? 'Next event' : 'Próximo evento'} · ${e.source}`}</div>
      {e.empty && <div className="eventTitle">{en ? 'No upcoming events' : 'No hay próximos eventos'}</div>}

      {agendaItems.length > 0 && (
        <div style={{ marginTop: 10, marginBottom: 12 }}>
          <h3 className="agenda-subtitle">{en ? 'All your dates' : 'Todas tus fechas'}</h3>
          <ol className="agenda-list">
            {agendaItems.map(item => {
              const dateLabel = item.at.toLocaleString(en ? 'en-GB' : 'es-ES', {
                dateStyle: 'short', timeStyle: 'short'
              });
              const deleteLabel = `${en ? 'Delete' : 'Eliminar'} ${item.title}`;
              return (
                <li key={item.id} className="task" style={{ padding: '5px 6px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.title}
                    </div>
                    <small style={{ color: 'var(--muted)', fontSize: 11 }}>
                      <time dateTime={item.at.toISOString()}>{dateLabel}</time>
                      {' · '}{item.label}{' · '}{item.source}
                    </small>
                  </div>
                  {item.isLocal && (
                    <button onClick={() => onDeleteLocalEvent(item.id)} title={deleteLabel} aria-label={deleteLabel}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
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
      {/* La hora va dentro del desplegable de fecha y hora; Tipo queda en
          su propia fila debajo, fuera del calendario. */}
      <DateTimeField value={start} onChange={setStart} lang={lang} onOpenChange={setCalOpen} />
      {/* Con el calendario abierto su fila se oculta: dentro del desplegable
          solo van fecha y hora; Tipo vive fuera, en esta fila. */}
      {!calOpen && (
      <div className="event-form-row">
        <label className="event-kind">
          <span>{en ? 'Type' : 'Tipo'}</span>
          <select value={kind} onChange={e => setKind(e.target.value)} aria-label={en ? 'Type of date' : 'Tipo de fecha'}>
            {KINDS.map(([value, es, labelEn]) => (
              <option key={value} value={value}>{en ? labelEn : es}</option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={add}>
          {en ? 'Schedule' : 'Agendar'}
        </button>
      </div>
      )}
    </>
  );
}
