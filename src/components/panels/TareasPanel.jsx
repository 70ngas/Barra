import React, { useState } from 'react';
import { CheckSquare, Trash2 } from 'lucide-react';

export default function TareasPanel({ tasks, setTasks, onDelete }) {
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
      <h3>
        <CheckSquare size={18} color="var(--accent)" /> Tareas
      </h3>
      <div className="sub">Se guardan en este equipo · aviso 1 h antes</div>
      {tasks.length === 0 && <div className="sub">Sin tareas pendientes. Añade una abajo.</div>}
      <div>
        {tasks.map((t, i) => (
          <div key={i} className={'task ' + (t.done ? 'done' : '')}>
            <input
              type="checkbox"
              checked={t.done}
              onChange={() => setTasks(ts => ts.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
            />
            <span>
              {t.t}
              {t.due && (
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  {new Date(t.due).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}
                </small>
              )}
            </span>
            <button onClick={() => onDelete(i)} title="Eliminar">
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>
      <input
        type="text"
        value={value}
        placeholder="Nueva tarea"
        style={{ marginTop: 8, width: '100%' }}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') add();
        }}
      />
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <input type="datetime-local" value={due} onChange={e => setDue(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
        <button className="btn" onClick={add}>
          Añadir
        </button>
      </div>
    </>
  );
}
