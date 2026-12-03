import React, { useState, useEffect, useRef } from 'react';
import { Send } from 'lucide-react';
import { t } from '../../i18n/index.js';

export default function ChatPanel({ chat, onSend, aiEnabled, speaking, lang, memory, onForget }) {
  const [value, setValue] = useState('');
  const logRef = useRef(null);
  const inputRef = useRef(null);
  const L = key => t(lang, key);
  const en = lang === 'en';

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
    { label: L('summary'), text: en ? 'Day summary' : 'Resumen del día' },
    { label: L('addTask'), action: () => { setValue(en ? 'Add task: ' : 'Añadir tarea: '); inputRef.current?.focus(); } },
    { label: L('addNote'), action: () => { setValue(en ? 'Add note: ' : 'Añadir nota: '); inputRef.current?.focus(); } },
    { label: en ? 'Schedule' : 'Agendar', action: () => { setValue(en ? 'Schedule ' : 'Agendar '); inputRef.current?.focus(); } },
    { label: L('whatTime'), text: en ? 'What time is it?' : '¿Qué hora es?' },
    { label: L('help'), text: en ? 'Help' : 'Ayuda' }
  ];

  return (
    <>
      <h2>
        {L('assistant')}{' '}
        <span className="badge">{aiEnabled ? L('aiOnline') : L('aiLocal')}</span>
        {speaking && <span className="voice-bars" aria-hidden="true"><i /><i /><i /><i /></span>}
      </h2>
      <div className="sub">{aiEnabled ? L('aiOnlineDesc') : L('aiLocalDesc')}</div>
      {(memory?.name || memory?.lastFact) && (
        <div className="assistant-memory">
          <span>{en ? 'Remembers' : 'Recuerda'}: {memory.name || memory.lastFact}</span>
          <button onClick={onForget} title={en ? 'Forget' : 'Olvidar'} aria-label={en ? 'Forget' : 'Olvidar'}>×</button>
        </div>
      )}
      <div className="chatlog" ref={logRef} role="log" aria-live="polite" aria-relevant="additions text">
        {(Array.isArray(chat) ? chat : []).map((m, i) => (
          <div key={i} className={'bubble ' + (m?.role || 'bot')}>
            {typeof m?.text === 'string' ? m.text : ''}
          </div>
        ))}
      </div>
      <div className="chips">
        {chips.map(c => (
          <button key={c.label} onClick={() => (c.text ? onSend(c.text) : c.action())}>{c.label}</button>
        ))}
      </div>
      <div className="chatbar">
        <input ref={inputRef} value={value} onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') submit(); }} placeholder={L('placeholderChat')} aria-label={L('placeholderChat')} />
        <button onClick={submit}><Send size={13} /> {L('send')}</button>
      </div>
    </>
  );
}
