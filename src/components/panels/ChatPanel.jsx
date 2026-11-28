import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, Send } from 'lucide-react';

export default function ChatPanel({ chat, onSend, aiEnabled }) {
  const [value, setValue] = useState('');
  const logRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [chat]);

  const submit = () => {
    if (value.trim()) {
      onSend(value);
      setValue('');
    }
  };

  const chips = [
    { label: 'Resumen del día', text: 'Resumen del día' },
    { label: 'Añadir tarea', action: () => { setValue('Añadir tarea: '); inputRef.current?.focus(); } },
    { label: 'Añadir nota', action: () => { setValue('Añadir nota: '); inputRef.current?.focus(); } },
    { label: 'Agendar', action: () => { setValue('Agendar '); inputRef.current?.focus(); } },
    { label: '¿Qué hora es?', text: '¿Qué hora es?' },
    { label: 'Ayuda', text: 'Ayuda' }
  ];

  return (
    <>
      <h3>
        <Sparkles size={18} color="var(--accent)" /> Asistente{' '}
        <span className="badge">{aiEnabled ? 'IA · en línea' : 'local · sin envío'}</span>
      </h3>
      <div className="sub">
        {aiEnabled ? 'Conectado a tu API con los datos locales como contexto' : 'Respuestas locales con los datos de la barra'}
      </div>
      <div className="chatlog" ref={logRef}>
        {chat.map((m, i) => (
          <div key={i} className={'bubble ' + m.role}>
            {m.text}
          </div>
        ))}
      </div>
      <div className="chips">
        {chips.map(c => (
          <button key={c.label} onClick={() => (c.text ? onSend(c.text) : c.action())}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="chatbar">
        <input
          ref={inputRef}
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') submit();
          }}
          placeholder="Escribe a la barra…"
        />
        <button onClick={submit}>
          <Send size={13} /> Enviar
        </button>
      </div>
    </>
  );
}
