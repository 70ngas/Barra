import React, { useState, useEffect } from 'react';
import { GitBranch } from 'lucide-react';

export default function GithubPanel({ user, setUser, events, recent, error, label, lang }) {
  const en = lang === 'en';
  const [value, setValue] = useState(user);
  useEffect(() => setValue(user), [user]);

  return (
    <>
      <h2>
        <GitBranch size={18} color="var(--accent)" /> GitHub {user && <span className="badge">{user}</span>}
      </h2>
      <div className="sub">
        {en ? 'Public activity' : 'Actividad pública'} · {recent.length} {en ? 'events in 24 h' : 'eventos en 24 h'}
      </div>
      {error && <div className="sub">{error}</div>}
      {!user && <div className="sub">{en ? 'Set your GitHub username in Settings.' : 'Pon tu usuario de GitHub en Ajustes.'}</div>}
      <div className="appResults">
        {events.slice(0, 6).map((ev, i) => (
          <div key={i} className="row">
            <span>
              {label(ev.type)} {en ? 'on' : 'en'} {ev.repo?.name || 'GitHub'}
            </span>
            <span>{new Date(ev.created_at).toLocaleString(en ? 'en-GB' : 'es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        ))}
      </div>
      <div className="chatbar" style={{ marginTop: 10 }}>
        <input
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && value.trim()) setUser(value.trim());
          }}
          placeholder={en ? 'GitHub username' : 'Usuario de GitHub'}
        />
        <button onClick={() => value.trim() && setUser(value.trim())}>{en ? 'Go' : 'Ir'}</button>
      </div>
    </>
  );
}
