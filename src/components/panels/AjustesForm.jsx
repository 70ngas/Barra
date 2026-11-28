import React from 'react';
import { Settings } from 'lucide-react';

export default function AjustesForm({
  edge, setEdge,
  size, setSize,
  theme, setTheme,
  alwaysOnTop, setAlwaysOnTop,
  autoHide, setAutoHide,
  calConfig, setCalConfig,
  aiConfig, setAiConfig,
  onSaveCal, onSaveAi
}) {
  return (
    <>
      <h3>
        <Settings size={18} color="var(--accent)" /> Ajustes de la barra
      </h3>
      <div className="sub">Comportamiento, apariencia y servicios</div>

      <p>
        <strong>Posición en pantalla</strong>
      </p>
      <div className="grid">
        <button className={'opt ' + (edge === 'top' ? 'sel' : '')} onClick={() => setEdge('top')}>
          Arriba
        </button>
        <button className={'opt ' + (edge === 'bottom' ? 'sel' : '')} onClick={() => setEdge('bottom')}>
          Abajo
        </button>
      </div>

      <p>
        <strong>Comportamiento</strong>
      </p>
      <div className="grid">
        <button className={'opt ' + (alwaysOnTop ? 'sel' : '')} onClick={() => setAlwaysOnTop(v => !v)}>
          {alwaysOnTop ? 'Siempre visible: Sí' : 'Siempre visible: No'}
        </button>
        <button className={'opt ' + (autoHide ? 'sel' : '')} onClick={() => setAutoHide(v => !v)}>
          {autoHide ? 'Auto-ocultar: Sí' : 'Auto-ocultar: No'}
        </button>
      </div>

      <p>
        <strong>Tamaño del dock</strong>
      </p>
      <div className="grid">
        {[
          ['s', 'Pequeño'],
          ['m', 'Mediano'],
          ['l', 'Grande']
        ].map(([v, l]) => (
          <button key={v} className={'opt ' + (size === v ? 'sel' : '')} onClick={() => setSize(v)}>
            {l}
          </button>
        ))}
      </div>

      <p>
        <strong>Tema de color</strong>
      </p>
      <div className="grid">
        <button className={'opt ' + (theme === 'dark' ? 'sel' : '')} onClick={() => setTheme('dark')}>
          Oscuro
        </button>
        <button className={'opt ' + (theme === 'light' ? 'sel' : '')} onClick={() => setTheme('light')}>
          Claro
        </button>
      </div>

      <p>
        <strong>Calendario (iCal)</strong>
      </p>
      <div className="aihint">Google Calendar → ⚙ → Ajustes de tu calendario → Dirección secreta en formato iCal</div>
      <input
        type="text"
        placeholder="https://calendar.google.com/calendar/ical/..."
        value={calConfig.ics_url}
        onChange={e => setCalConfig(c => ({ ...c, ics_url: e.target.value }))}
      />
      <div className="foot">
        <button onClick={onSaveCal}>Guardar URL iCal</button>
      </div>

      <p>
        <strong>IA (API compatible con OpenAI)</strong>
      </p>
      <div className="aihint">La clave se guarda localmente en %APPDATA%\barra\ai.json</div>
      <input
        type="password"
        placeholder="Clave API"
        value={aiConfig.api_key}
        onChange={e => setAiConfig(c => ({ ...c, api_key: e.target.value }))}
      />
      <input
        type="text"
        placeholder="Modelo (ej. openai/gpt-oss-20b o llama-3.3-70b-versatile)"
        value={aiConfig.model}
        onChange={e => setAiConfig(c => ({ ...c, model: e.target.value }))}
      />
      <input
        type="text"
        placeholder="URL base"
        value={aiConfig.base_url}
        onChange={e => setAiConfig(c => ({ ...c, base_url: e.target.value }))}
      />
      <div className="foot">
        <button onClick={onSaveAi}>Guardar IA</button>
      </div>
    </>
  );
}
