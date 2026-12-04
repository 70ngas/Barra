import React, { useState } from 'react';
import { CheckSquare, Trash2 } from 'lucide-react';

export default function TareasPanel({ tasks, setTasks, onDelete, lang }) {
  const en = lang === 'en';
  const [value, setValue] = useState('');
  const [due, setDue] = useState('');

  const add = () => {
    if (!value.trim()) return;
    setTasks(ts => [...ts, { t: value.trim(), done: false, due: due ? new Date(due).toISOString() : null }]);
    setValue('');
    setDue('');
  };

  return (
    <>
      <h2>
        <CheckSquare size={18} color="var(--accent)" /> {en ? 'Tasks' : 'Tareas'}
      </h2>
      <div className="sub">{en ? 'Saved on this device · reminder one hour before' : 'Se guardan en este equipo · aviso una hora antes'}</div>
      {tasks.length === 0 && <div className="sub">{en ? 'No pending tasks. Add one below.' : 'Sin tareas pendientes. Añade una abajo.'}</div>}
      <div>
        {tasks.map((t, i) => (
          <div key={i} className={'task ' + (t.done ? 'done' : '')}>
            <input
              type="checkbox"
              checked={t.done}
              aria-label={t.t}
              onChange={() => setTasks(ts => ts.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
            />
            <span>
              {t.t}
              {t.due && (
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  {new Date(t.due).toLocaleString(en ? 'en-GB' : 'es-ES', { dateStyle: 'medium', timeStyle: 'short' })}
                </small>
              )}
            </span>
            <button onClick={() => onDelete(i)} title={en ? 'Delete' : 'Eliminar'} aria-label={en ? 'Delete' : 'Eliminar'}>
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>
      <input
        type="text"
        value={value}
        placeholder={en ? 'New task' : 'Nueva tarea'}
        aria-label={en ? 'New task' : 'Nueva tarea'}
        style={{ marginTop: 8, width: '100%' }}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') add();
        }}
      />
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <input type="datetime-local" value={due} onChange={e => setDue(e.target.value)} style={{ flex: 1, minWidth: 0 }} aria-label={en ? 'Due date' : 'Fecha límite'} />
        <button className="btn" onClick={add}>
          {en ? 'Add' : 'Añadir'}
        </button>
      </div>
    </>
  );
}
