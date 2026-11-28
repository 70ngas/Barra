import React, { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Search } from 'lucide-react';

export default function BuscadorPanel({ apps, onToast }) {
  const [q, setQ] = useState('');
  const results = apps.filter(a => a.name.toLowerCase().includes(q.toLowerCase())).slice(0, 12);

  const launch = async app => {
    try {
      await invoke('open_app', { path: app.path });
      onToast?.('Abriendo ' + app.name);
    } catch (e) {
      onToast?.('No se pudo abrir: ' + (e?.message || e));
    }
  };

  return (
    <>
      <h3>
        <Search size={18} color="var(--accent)" /> Buscador de Apps
      </h3>
      <div className="sub">Menú Inicio · {apps.length} detectadas</div>
      <input
        type="text"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="Buscar una app para abrir…"
        autoFocus
      />
      <div className="appResults">
        {results.map((a, i) => (
          <button key={i} onClick={() => launch(a)}>
            {a.name}
          </button>
        ))}
        {q && results.length === 0 && <div className="sub">Sin resultados encontrados</div>}
      </div>
    </>
  );
}
