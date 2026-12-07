import React, { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Search } from 'lucide-react';
import { localizeError } from '../../utils/errors.js';

export default function BuscadorPanel({ apps, onToast, lang }) {
  const en = lang === 'en';
  const [q, setQ] = useState('');
  const results = apps.filter(a => a.name.toLowerCase().includes(q.toLowerCase())).slice(0, 12);

  const launch = async app => {
    try {
      await invoke('open_app', { path: app.path });
      onToast?.((en ? 'Opening ' : 'Abriendo ') + app.name);
    } catch (e) {
      onToast?.((en ? 'Could not open: ' : 'No se pudo abrir: ') + localizeError(e?.message || e, lang));
    }
  };

  return (
    <>
      <h2>
        <Search size={18} color="var(--accent)" /> {en ? 'App search' : 'Buscador de Apps'}
      </h2>
      <div className="sub">{en ? `Start menu · ${apps.length} found` : `Menú Inicio · ${apps.length} detectadas`}</div>
      <input
        type="text"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder={en ? 'Search an app to open…' : 'Buscar una app para abrir…'}
        autoFocus
      />
      <div className="appResults">
        {results.map((a, i) => (
          <button key={i} onClick={() => launch(a)}>
            {a.name}
          </button>
        ))}
        {q && results.length === 0 && <div className="sub">{en ? 'No results found' : 'Sin resultados encontrados'}</div>}
      </div>
    </>
  );
}
