import React, { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow, currentMonitor, LogicalSize, LogicalPosition } from '@tauri-apps/api/window';
import { isPermissionGranted, requestPermission, cancel } from '@tauri-apps/plugin-notification';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, Cpu, CalendarClock, CheckSquare, FileText, Calendar,
  Search, GripVertical, Mic, Square, Plus, Settings, X, Send,
  Trash2, Music, Play, Pause, SkipBack, SkipForward,
  CloudSun, Timer, GitBranch, Gauge, RotateCcw
} from 'lucide-react';

import { MODULES, DEFAULT_WIDGETS } from './modules.js';
import {
  pad, norm, load, save, notifId, findApp,
  clockParts, eventInfo, getUpcomingEvents,
  speakText, parseTaskTime, stripTaskTime,
  summarize, respond, taskLabel, notifyNow
} from './utils/helpers.js';
import { useSystemStats } from './hooks/useSystemStats.js';
import { useMedia } from './hooks/useMedia.js';
import { useCalendar } from './hooks/useCalendar.js';
import { useWeather } from './hooks/useWeather.js';
import { useGithub } from './hooks/useGithub.js';
import { useAiLimits } from './hooks/useAiLimits.js';

const fmtTime = seconds => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);

// ─── Panels ────────────────────────────────────────────────────────────────────

function ChatPanel({ chat, onSend, aiEnabled }) {
  const [value, setValue] = useState('');
  const logRef = useRef(null);
  const inputRef = useRef(null);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [chat]);
  const submit = () => { if (value.trim()) { onSend(value); setValue(''); } };
  const chips = [
    { label: 'Resumen del día', text: 'Resumen del día' },
    { label: 'Añadir tarea', action: () => { setValue('Añadir tarea: '); inputRef.current?.focus(); } },
    { label: 'Añadir nota', action: () => { setValue('Añadir nota: '); inputRef.current?.focus(); } },
    { label: 'Agendar', action: () => { setValue('Agendar '); inputRef.current?.focus(); } },
    { label: '¿Qué hora es?', text: '¿Qué hora es?' },
    { label: 'Ayuda', text: 'Ayuda' }
  ];
  return <>
    <h3><Sparkles size={18} color="var(--accent)" /> Asistente <span className="badge">{aiEnabled ? 'IA · en línea' : 'local · sin envío'}</span></h3>
    <div className="sub">{aiEnabled ? 'Conectado a tu API con los datos locales como contexto' : 'Respuestas locales con los datos de la barra'}</div>
    <div className="chatlog" ref={logRef}>{chat.map((m, i) => <div key={i} className={'bubble ' + m.role}>{m.text}</div>)}</div>
    <div className="chips">
      {chips.map(c => <button key={c.label} onClick={() => c.text ? onSend(c.text) : c.action()}>{c.label}</button>)}
    </div>
    <div className="chatbar">
      <input ref={inputRef} value={value} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit(); }} placeholder="Escribe a la barra…" />
      <button onClick={submit}><Send size={13} /> Enviar</button>
    </div>
  </>;
}

function MusicaPanel({ media, onControl }) {
  return <>
    <h3><Music size={18} color="var(--accent)" /> Multimedia{media?.app_name && <span className="badge">{media.app_name}</span>}</h3>
    <div className="sub">Control global de reproducción en Windows</div>
    {!media ? (
      <div className="media-empty">
        <div className="sub" style={{ margin: 0 }}>No hay reproducción multimedia activa en este momento.</div>
      </div>
    ) : (
      <div className="media-box">
        <div className="media-meta">
          <div className="media-title">{media.title || 'Sin título'}</div>
          <div className="media-artist">{media.artist || 'Artista desconocido'}</div>
          {media.album && <div className="media-album">{media.album}</div>}
        </div>
        <div className="media-controls">
          <button className="media-btn" onClick={() => onControl('prev')} title="Anterior"><SkipBack size={18} /></button>
          <button className="media-btn primary" onClick={() => onControl('play_pause')} title={media.is_playing ? 'Pausar' : 'Reproducir'}>
            {media.is_playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <button className="media-btn" onClick={() => onControl('next')} title="Siguiente"><SkipForward size={18} /></button>
        </div>
      </div>
    )}
  </>;
}

function TareasPanel({ tasks, setTasks, onDelete }) {
  const [value, setValue] = useState('');
  const [due, setDue] = useState('');
  const add = () => {
    if (!value.trim()) return;
    setTasks(ts => [...ts, { t: value.trim(), done: false, due: due ? new Date(due).toISOString() : null }]);
    setValue(''); setDue('');
  };
  return <>
    <h3><CheckSquare size={18} color="var(--accent)" /> Tareas</h3>
    <div className="sub">Se guardan en este equipo · aviso 1 h antes</div>
    {tasks.length === 0 && <div className="sub">Sin tareas pendientes. Añade una abajo.</div>}
    <div>{tasks.map((t, i) => <div key={i} className={'task ' + (t.done ? 'done' : '')}>
      <input type="checkbox" checked={t.done} onChange={() => setTasks(ts => ts.map((x, j) => j === i ? { ...x, done: !x.done } : x))} />
      <span>{t.t}{t.due && <small style={{ display: 'block', color: 'var(--muted)' }}>{new Date(t.due).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}</small>}</span>
      <button onClick={() => onDelete(i)} title="Eliminar"><Trash2 size={13} /></button>
    </div>)}</div>
    <input type="text" value={value} placeholder="Nueva tarea" style={{ marginTop: 8, width: '100%' }}
      onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
      <input type="datetime-local" value={due} onChange={e => setDue(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
      <button className="btn" onClick={add}>Añadir</button>
    </div>
  </>;
}

function SistemaPanel({ stats }) {
  return <>
    <h3><Cpu size={18} color="var(--accent)" /> Sistema</h3>
    <div className="sub">Datos de hardware en tiempo real</div>
    <div className="meterRow"><span>CPU</span><div className="meter"><i style={{ width: stats.cpu + '%' }} /></div><span>{Math.round(stats.cpu)}%</span></div>
    <div className="meterRow"><span>Memoria</span><div className="meter"><i style={{ width: stats.ram + '%' }} /></div><span>{Math.round(stats.ram)}%</span></div>
    <div className="row"><span>En uso</span><span>{stats.ram_used_gb.toFixed(1)} GB de {stats.ram_total_gb.toFixed(1)} GB</span></div>
    {(stats.gpus || []).length === 0 && <div className="sub" style={{ marginTop: 10 }}>Sin datos de GPU dedicados</div>}
    {(stats.gpus || []).map((gpu, i) => <div key={i} style={{ marginTop: 10 }}>
      <div className="row" style={{ border: 0 }}><span style={{ fontWeight: 600 }}>{gpu.name}</span><span>{Math.round(gpu.usage)}%</span></div>
      <div className="meterRow"><span>VRAM</span><div className="meter"><i style={{ width: (gpu.total_gb > 0 ? gpu.used_gb / gpu.total_gb * 100 : 0) + '%' }} /></div><span>{gpu.used_gb.toFixed(1)}/{gpu.total_gb.toFixed(1)} GB</span></div>
    </div>)}
  </>;
}

function AgendaPanel({ now, upcomingEvents, onAddLocalEvent, onDeleteLocalEvent }) {
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const next = upcomingEvents[0];
  const e = eventInfo(now, next);
  const add = () => {
    if (!title.trim() || !start) return;
    const d = new Date(start);
    if (isNaN(d)) return;
    onAddLocalEvent(title.trim(), d.toISOString());
    setTitle(''); setStart('');
  };
  return <>
    <h3><CalendarClock size={18} color="var(--accent)" /> Eventos</h3>
    <div className="sub">{e.empty ? 'Calendario local e iCal' : `Próximo evento · ${e.source}`}</div>
    {e.empty && <div className="eventTitle">No hay próximos eventos</div>}
    {upcomingEvents.length > 0 && (
      <div style={{ marginTop: 10, marginBottom: 12 }}>
        {upcomingEvents.map((ev, i) => {
          const d = new Date(ev.start);
          const dateLabel = isNaN(d) ? '' : d.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
          return (
            <div key={ev.id || i} className="task" style={{ padding: '5px 6px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 500, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.title}</div>
                <small style={{ color: 'var(--muted)', fontSize: 11 }}>{dateLabel} · {ev.source}{i === 0 ? ' · próximo' : ''}</small>
              </div>
              {ev.isLocal && (
                <button onClick={() => onDeleteLocalEvent(ev.id)} title="Eliminar evento"><Trash2 size={13} /></button>
              )}
            </div>
          );
        })}
      </div>
    )}
    <input type="text" value={title} placeholder="Nuevo evento o cita" style={{ marginTop: 6, width: '100%' }}
      onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
      <input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
      <button className="btn" onClick={add}>Agendar</button>
    </div>
  </>;
}

function NotasPanel({ notes, setNotes }) {
  return <>
    <h3><FileText size={18} color="var(--accent)" /> Notas Rápidas</h3>
    <div className="sub">Texto libre guardado localmente</div>
    <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Escribe notas aquí…" />
  </>;
}

function CalendarioPanel({ now }) {
  const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(<div key={'e' + i} />);
  for (let i = 1; i <= n; i++) cells.push(<div key={i} className={i === now.getDate() ? 'today' : ''}>{i}</div>);
  return <>
    <h3><Calendar size={18} color="var(--accent)" /> Calendario</h3>
    <div className="sub">{months[now.getMonth()]} {now.getFullYear()}</div>
    <div className="cal">{[0,1,2,3,4,5,6].map(d => <div key={d} className="wd">{days[d][0].toUpperCase()}</div>)}{cells}</div>
  </>;
}

function BuscadorPanel({ apps, onToast }) {
  const [q, setQ] = useState('');
  const results = apps.filter(a => a.name.toLowerCase().includes(q.toLowerCase())).slice(0, 12);
  const launch = async app => {
    try { await invoke('open_app', { path: app.path }); onToast?.('Abriendo ' + app.name); }
    catch (e) { onToast?.('No se pudo abrir: ' + (e?.message || e)); }
  };
  return <>
    <h3><Search size={18} color="var(--accent)" /> Buscador de Apps</h3>
    <div className="sub">Menú Inicio · {apps.length} detectadas</div>
    <input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar una app para abrir…" autoFocus />
    <div className="appResults">
      {results.map((a, i) => <button key={i} onClick={() => launch(a)}>{a.name}</button>)}
      {q && results.length === 0 && <div className="sub">Sin resultados encontrados</div>}
    </div>
  </>;
}

function ClimaPanel({ weather, city, onCity }) {
  const [value, setValue] = useState(city);
  useEffect(() => setValue(city), [city]);
  return <>
    <h3><CloudSun size={18} color="var(--accent)" /> Clima {city && <span className="badge">{city}</span>}</h3>
    <div className="sub">Open-Meteo · sin clave de API</div>
    {weather?.error ? <div className="sub">{weather.error}</div>
      : !weather ? <div className="sub">Cargando…</div>
      : <>
        <div className="clima-main">
          <span className="clima-temp">{weather.temp}°</span>
          <span>{weather.desc}<small>Mín {weather.min}° · Máx {weather.max}°</small></span>
        </div>
        <div className="row"><span>Humedad</span><span>{weather.humidity}%</span></div>
        <div className="row"><span>Viento</span><span>{weather.wind} km/h</span></div>
      </>}
    <div className="chatbar" style={{ marginTop: 10 }}>
      <input value={value} onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && value.trim()) onCity(value.trim()); }} placeholder="Ciudad" />
      <button onClick={() => value.trim() && onCity(value.trim())}>Ir</button>
    </div>
  </>;
}

function PomodoroPanel({ pomo, onStart, onPause, onReset, onMode }) {
  const total = pomo.mode === 'focus' ? 25 * 60 : 5 * 60;
  const pct = Math.max(0, Math.min(100, (1 - pomo.remaining / total) * 100));
  return <>
    <h3><Timer size={18} color="var(--accent)" /> Enfoque <span className="badge">{pomo.mode === 'focus' ? 'Pomodoro' : 'Descanso'}</span></h3>
    <div className="sub">25 min de enfoque · 5 min de descanso</div>
    <div className="pomo-time">{fmtTime(pomo.remaining)}</div>
    <div className="meter"><i style={{ width: pct + '%' }} /></div>
    <div className="grid" style={{ marginTop: 12 }}>
      <button className={'opt ' + (pomo.mode === 'focus' ? 'sel' : '')} onClick={() => onMode('focus')}>Enfocar</button>
      <button className={'opt ' + (pomo.mode === 'break' ? 'sel' : '')} onClick={() => onMode('break')}>Descanso</button>
    </div>
    <div className="foot">
      <button onClick={onReset}><RotateCcw size={13} /> Reiniciar</button>
      {pomo.running
        ? <button onClick={onPause}><Pause size={13} /> Pausar</button>
        : <button onClick={onStart}><Play size={13} /> Iniciar</button>}
    </div>
  </>;
}

function GithubPanel({ user, setUser, events, recent, error, label }) {
  const [value, setValue] = useState(user);
  useEffect(() => setValue(user), [user]);
  return <>
    <h3><GitBranch size={18} color="var(--accent)" /> GitHub {user && <span className="badge">{user}</span>}</h3>
    <div className="sub">Actividad pública · {recent.length} eventos en 24 h</div>
    {error && <div className="sub">{error}</div>}
    {!user && <div className="sub">Pon tu usuario de GitHub en Ajustes.</div>}
    <div className="appResults">
      {events.slice(0, 6).map((ev, i) => (
        <div key={i} className="row">
          <span>{label(ev.type)} en {ev.repo?.name || 'GitHub'}</span>
          <span>{new Date(ev.created_at).toLocaleDateString('es-ES')}</span>
        </div>
      ))}
    </div>
    <div className="chatbar" style={{ marginTop: 10 }}>
      <input value={value} onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && value.trim()) setUser(value.trim()); }} placeholder="Usuario de GitHub" />
      <button onClick={() => value.trim() && setUser(value.trim())}>Ir</button>
    </div>
  </>;
}

function LimitesPanel({ limits, error }) {
  const pct = (value, limit) => limit ? Math.max(0, Math.min(100, Math.round(value / limit * 100))) : 0;
  return <>
    <h3><Gauge size={18} color="var(--accent)" /> Cuotas IA <span className="badge">API</span></h3>
    <div className="sub">Límites reales de tu clave API</div>
    {error && <div className="sub">{error}</div>}
    {!error && !limits && <div className="sub">Cargando…</div>}
    {limits && <>
      <div className="meterRow"><span>Requests</span><div className="meter"><i style={{ width: pct(limits.requests_remaining, limits.requests_limit) + '%' }} /></div><span>{limits.requests_remaining ?? '—'}/{limits.requests_limit ?? '—'}</span></div>
      <div className="meterRow"><span>Tokens</span><div className="meter"><i style={{ width: pct(limits.tokens_remaining, limits.tokens_limit) + '%' }} /></div><span>{limits.tokens_remaining ?? '—'}/{limits.tokens_limit ?? '—'}</span></div>
      <div className="row"><span>Reset requests</span><span>{limits.reset_requests || '—'}</span></div>
      <div className="row"><span>Reset tokens</span><span>{limits.reset_tokens || '—'}</span></div>
    </>}
  </>;
}

function AjustesForm({
  edge, setEdge, size, setSize, theme, setTheme,
  calConfig, setCalConfig, aiConfig, setAiConfig,
  onSaveCal, onSaveAi,
  alwaysOnTop, setAlwaysOnTop, autoHide, setAutoHide,
  weatherCity, setWeatherCity, githubUser, setGithubUser,
  meetingMode, setMeetingMode, systemAlerts, setSystemAlerts,
  aiModels, aiModelsError, onLoadModels
}) {
  const sttModels = (aiModels || []).filter(m => /whisper|transcribe|speech|audio/i.test(m));
  return <>
    <h3><Settings size={18} color="var(--accent)" /> Ajustes de la barra</h3>
    <div className="sub">Comportamiento, apariencia y servicios</div>

    <p><strong>Posición en pantalla</strong></p>
    <div className="grid">
      <button className={'opt ' + (edge === 'top' ? 'sel' : '')} onClick={() => setEdge('top')}>Arriba</button>
      <button className={'opt ' + (edge === 'bottom' ? 'sel' : '')} onClick={() => setEdge('bottom')}>Abajo</button>
    </div>

    <p><strong>Tamaño del dock</strong></p>
    <div className="grid">
      {[['s', 'Pequeño'], ['m', 'Mediano'], ['l', 'Grande']].map(([v, l]) => (
        <button key={v} className={'opt ' + (size === v ? 'sel' : '')} onClick={() => setSize(v)}>{l}</button>
      ))}
    </div>

    <p><strong>Tema de color</strong></p>
    <div className="grid">
      <button className={'opt ' + (theme === 'dark' ? 'sel' : '')} onClick={() => setTheme('dark')}>Oscuro</button>
      <button className={'opt ' + (theme === 'light' ? 'sel' : '')} onClick={() => setTheme('light')}>Claro</button>
    </div>

    <p><strong>Comportamiento de la ventana</strong></p>
    <div className="grid">
      <button className={'opt ' + (alwaysOnTop ? 'sel' : '')} onClick={() => setAlwaysOnTop(v => !v)}>
        {alwaysOnTop ? '📌 Siempre visible' : 'Siempre visible'}
      </button>
      <button className={'opt ' + (autoHide ? 'sel' : '')} onClick={() => setAutoHide(v => !v)}>
        {autoHide ? '👁 Auto-ocultar' : 'Auto-ocultar'}
      </button>
    </div>

    <p><strong>Automatizaciones</strong></p>
    <div className="grid">
      <button className={'opt ' + (meetingMode ? 'sel' : '')} onClick={() => setMeetingMode(v => !v)}>
        {meetingMode ? '✓ ' : ''}Modo Reunión
      </button>
      <button className={'opt ' + (systemAlerts ? 'sel' : '')} onClick={() => setSystemAlerts(v => !v)}>
        {systemAlerts ? '✓ ' : ''}Alerta de sistema
      </button>
    </div>
    <div className="aihint">Modo Reunión pausa la música 5 min antes de un evento. Alerta de sistema resalta Sistema y trae la barra al frente si CPU/GPU supera el 90% sostenido. Con otra app a pantalla completa, la barra se oculta.</div>

    <p><strong>Servicios conectados</strong></p>
    <div className="aihint">Ciudad para el clima (Open-Meteo) y usuario para actividad pública de GitHub</div>
    <input type="text" placeholder="Ciudad (ej. Madrid)" value={weatherCity}
      onChange={e => setWeatherCity(e.target.value)} />
    <input type="text" placeholder="Usuario de GitHub" value={githubUser}
      onChange={e => setGithubUser(e.target.value)} />

    <p><strong>Calendario (iCal)</strong></p>
    <div className="aihint">{calConfig.ics_url ? 'URL iCal configurada' : 'Sin URL iCal: los eventos que veas son locales'}<br />Google Calendar → ⚙ → Ajustes de tu calendario → Dirección secreta en formato iCal</div>
    <input type="text" placeholder="https://calendar.google.com/calendar/ical/..."
      value={calConfig.ics_url} onChange={e => setCalConfig(c => ({ ...c, ics_url: e.target.value }))} />
    <div className="foot"><button onClick={onSaveCal}>Guardar URL iCal</button></div>

    <p><strong>IA (API compatible con OpenAI)</strong></p>
    <div className="aihint">Cualquier proveedor con /chat/completions. La clave se guarda en %APPDATA%\barra\ai.json</div>
    <input type="password" placeholder="Clave API"
      value={aiConfig.api_key} onChange={e => setAiConfig(c => ({ ...c, api_key: e.target.value }))} />
    <input type="text" placeholder="URL base (ej. https://api.openai.com/v1)"
      value={aiConfig.base_url} onChange={e => setAiConfig(c => ({ ...c, base_url: e.target.value }))} />
    <div className="aihint">Modelos que ofrece tu API</div>
    <div className="foot"><button onClick={onSaveAi}>Guardar IA</button></div>
    {aiModelsError && <div className="aihint" style={{ color: '#f87171' }}>Error: {aiModelsError}</div>}
    <select value={aiConfig.model} onChange={e => setAiConfig(c => ({ ...c, model: e.target.value }))}>
      <option value="">— elegir modelo —</option>
      {(aiModels || []).map(m => <option key={m} value={m}>{m}</option>)}
      {aiConfig.model && !(aiModels || []).includes(aiConfig.model) && <option value={aiConfig.model}>{aiConfig.model} (actual)</option>}
    </select>
    <div className="aihint">Modelos de voz detectados ({sttModels.length})</div>
    <select value={aiConfig.stt_model} onChange={e => setAiConfig(c => ({ ...c, stt_model: e.target.value }))}>
      <option value="">— elegir modelo de voz —</option>
      {sttModels.map(m => <option key={m} value={m}>{m}</option>)}
      {aiConfig.stt_model && !sttModels.includes(aiConfig.stt_model) && <option value={aiConfig.stt_model}>{aiConfig.stt_model} (actual)</option>}
    </select>
    <input type="text" placeholder="Modelo de transcripción (escribir otro)"
      value={aiConfig.stt_model} onChange={e => setAiConfig(c => ({ ...c, stt_model: e.target.value }))} />
    <div className="aihint">Idioma de la transcripción de voz</div>
    <select value={aiConfig.language} onChange={e => setAiConfig(c => ({ ...c, language: e.target.value }))}>
      <option value="es">Español (es)</option>
      <option value="en">English (en)</option>
      <option value="fr">Français (fr)</option>
      <option value="de">Deutsch (de)</option>
      <option value="pt">Português (pt)</option>
      <option value="it">Italiano (it)</option>
      <option value="ca">Català (ca)</option>
      <option value="gl">Galego (gl)</option>
    </select>
    <div className="foot"><button onClick={onLoadModels}>Cargar modelos</button></div>
  </>;
}

// ─── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  // ── Prefs ──
  const [edge, setEdge]     = useState(() => load('edge', 'top'));
  const [theme, setTheme]   = useState(() => load('theme', 'dark'));
  const [size, setSize]     = useState(() => load('size', 'm'));
  const [alwaysOnTop, setAlwaysOnTop] = useState(() => load('alwaysOnTop', false));
  const [autoHide, setAutoHide]       = useState(() => load('autoHide', false));
  const [meetingMode, setMeetingMode] = useState(() => load('meetingMode', false));
  const [systemAlerts, setSystemAlerts] = useState(() => load('systemAlerts', true));

  // ── Widgets ──
  const [widgets, setWidgets] = useState(() => {
    const saved = load('widgets', DEFAULT_WIDGETS).filter(id => id !== 'ajustes');
    if (!load('musica_v1', false) && !saved.includes('musica')) {
      save('musica_v1', true);
      return ['asistente', 'musica', ...saved.filter(x => x !== 'asistente')];
    }
    return saved;
  });

  // ── UI state ──
  const [panel, setPanel]     = useState(null);
  const [picker, setPicker]   = useState(false);
  const [settings, setSettings] = useState(false);
  const [toast, setToast]     = useState('');
  const [now, setNow]         = useState(new Date());
  const [listening, setListening] = useState(false);

  // ── Data ──
  const [chat, setChat]   = useState(() => load('chat', [{ role: 'bot', text: 'Hola. Puedo resumir tu día, agendar eventos, añadir tareas o controlar tu música.' }]));
  const [tasks, setTasks] = useState(() => {
    try {
      if (!localStorage.getItem('tasks_v1')) { localStorage.removeItem('tasks'); localStorage.setItem('tasks_v1', '1'); }
    } catch {}
    return load('tasks', []);
  });
  const [notes, setNotes] = useState(() => load('notes', 'Ideas sueltas:\n· Probar la barra arriba\n· Añadir un módulo nuevo'));
  const [aiConfig, setAiConfig] = useState({ api_key: '', base_url: '', model: '', stt_model: 'whisper-large-v3-turbo', language: 'es' });
  const [aiModels, setAiModels] = useState([]);
  const [aiModelsError, setAiModelsError] = useState('');
  const [appsList, setAppsList] = useState([]);
  const [pomo, setPomo] = useState(() => load('pomodoro', { mode: 'focus', remaining: 25 * 60, running: false, endsAt: null }));
  const [systemHot, setSystemHot] = useState(false);
  const [fullscreenApp, setFullscreenApp] = useState(false);

  // ── Custom hooks ──
  const showToast = useCallback(msg => { setToast(msg); setTimeout(() => setToast(''), 2200); }, []);
  const stats = useSystemStats(1500);
  const { media, controlMedia } = useMedia(showToast, 2000);
  const { calConfig, setCalConfig, upcomingEvents, nextEvent, addLocalEvent, deleteLocalEvent } = useCalendar(now);
  const { city: weatherCity, setCity: setWeatherCity, weather } = useWeather();
  const { user: githubUser, setUser: setGithubUser, events: ghEvents, recent: ghRecent, error: ghError, label: ghLabel } = useGithub();
  const { limits: aiLimits, error: limitsError } = useAiLimits();

  // ── Refs ──
  const winRef      = useRef(null);
  const dragRef     = useRef(null);
  const recorderRef = useRef(null);
  const speakRef    = useRef(false);
  const meetingKeyRef = useRef(null);
  const hotCountRef = useRef(0);
  const alertedRef  = useRef(false);
  const hiddenRef   = useRef(false);
  const fsOnRef     = useRef(0);
  const fsOffRef    = useRef(0);

  // ── Init ──
  useEffect(() => { invoke('load_ai_config').then(setAiConfig).catch(() => {}); }, []);
  useEffect(() => { loadAiModels(); }, []);
  useEffect(() => { invoke('list_apps').then(setAppsList).catch(() => setAppsList([])); }, []);
  useEffect(() => {
    invoke('get_installed_modules').then(ids => {
      if (!Array.isArray(ids) || !ids.length) return;
      if (localStorage.getItem('widgets') !== null || load('install_selection_done', false)) return;
      const valid = ids.filter(id => MODULES[id]);
      if (valid.length) setWidgets(valid);
      save('install_selection_done', true);
    }).catch(() => {});
  }, []);
  useEffect(() => { (async () => { try { if (!(await isPermissionGranted())) await requestPermission(); } catch {} })(); }, []);
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(h); }, []);

  // ── Persist ──
  useEffect(() => {
    save('edge', edge); save('theme', theme); save('size', size);
    save('widgets', widgets); save('chat', chat); save('tasks', tasks); save('notes', notes);
    save('alwaysOnTop', alwaysOnTop); save('autoHide', autoHide);
    save('meetingMode', meetingMode); save('systemAlerts', systemAlerts); save('pomodoro', pomo);
  }, [edge, theme, size, widgets, chat, tasks, notes, alwaysOnTop, autoHide, meetingMode, systemAlerts, pomo]);

  // ── Task notifications ──
  useEffect(() => {
    tasks.forEach(t => {
      if (!t.due) return;
      const key = 't:' + t.t + ':' + t.due;
      if (t.done) { cancel(notifId(key)).catch(() => {}); return; }
    });
  }, [tasks]);

  // ── Pomodoro ──
  const pomoStart = () => setPomo(p => ({ ...p, running: true, endsAt: Date.now() + p.remaining * 1000 }));
  const pomoPause = () => setPomo(p => {
    const left = p.endsAt ? Math.max(0, Math.ceil((p.endsAt - Date.now()) / 1000)) : p.remaining;
    return { ...p, running: false, endsAt: null, remaining: left };
  });
  const pomoReset = () => setPomo(p => ({ ...p, running: false, endsAt: null, remaining: p.mode === 'focus' ? 25 * 60 : 5 * 60 }));
  const pomoMode = mode => setPomo({ mode, remaining: mode === 'focus' ? 25 * 60 : 5 * 60, running: false, endsAt: null });

  useEffect(() => {
    if (!pomo.running || !pomo.endsAt) return;
    const left = Math.max(0, Math.ceil((pomo.endsAt - now.getTime()) / 1000));
    if (left <= 0) {
      setPomo(p => ({ ...p, running: false, endsAt: null, remaining: p.mode === 'focus' ? 5 * 60 : 25 * 60 }));
      notifyNow(
        pomo.mode === 'focus' ? 'Descanso' : 'Fin del descanso',
        pomo.mode === 'focus' ? '25 minutos de enfoque completados. Descansa 5 minutos.' : 'Descanso terminado. A por otro Pomodoro.'
      );
      showToast(pomo.mode === 'focus' ? '¡Descanso de 5 minutos!' : 'Descanso terminado');
    } else if (left !== pomo.remaining) {
      setPomo(p => ({ ...p, remaining: left }));
    }
  }, [now, pomo.running, pomo.endsAt, pomo.mode, pomo.remaining, showToast]);

  // ── Modo Reunión: pausar música 5 min antes de un evento ──
  useEffect(() => {
    if (!meetingMode || !nextEvent?.start || !media?.is_playing) return;
    const diff = new Date(nextEvent.start).getTime() - now.getTime();
    if (diff <= 0 || diff > 5 * 60 * 1000) return;
    const key = String(nextEvent.id || nextEvent.start);
    if (meetingKeyRef.current === key) return;
    meetingKeyRef.current = key;
    controlMedia('play_pause');
    notifyNow('Modo Reunión', 'Música pausada: ' + nextEvent.title + ' empieza en 5 minutos');
    showToast('Modo Reunión: música pausada');
  }, [meetingMode, nextEvent, media, now, controlMedia, showToast]);

  // ── Detectar app a pantalla completa ──
  useEffect(() => {
    const check = () => invoke('is_fullscreen_active').then(active => {
      setFullscreenApp(prev => {
        if (active) {
          fsOnRef.current += 1; fsOffRef.current = 0;
          return fsOnRef.current >= 3 ? true : prev;
        }
        fsOffRef.current += 1; fsOnRef.current = 0;
        return fsOffRef.current >= 2 ? false : prev;
      });
    }).catch(() => {
      setFullscreenApp(prev => {
        fsOffRef.current += 1; fsOnRef.current = 0;
        return fsOffRef.current >= 2 ? false : prev;
      });
    });
    check();
    const h = setInterval(check, 1000);
    return () => clearInterval(h);
  }, []);

  // ── Alerta de sistema: CPU/GPU > 90% sostenido ──
  useEffect(() => {
    if (!systemAlerts) {
      setSystemHot(false);
      hotCountRef.current = 0;
      alertedRef.current = false;
      return;
    }
    const cpu = stats.cpu || 0;
    const gpu = Math.max(0, ...(stats.gpus || []).map(g => g.usage || 0));
    const hot = cpu > 90 || gpu > 90;
    hotCountRef.current = hot ? hotCountRef.current + 1 : 0;
    if (hotCountRef.current >= 3 && !alertedRef.current) {
      alertedRef.current = true;
      setSystemHot(true);
      notifyNow('Sistema al límite', 'CPU ' + Math.round(cpu) + '% · GPU ' + Math.round(gpu) + '% sostenidos');
      showToast('Sistema al límite: CPU/GPU > 90%');
    } else if (!hot && hotCountRef.current === 0 && alertedRef.current) {
      alertedRef.current = false;
      setSystemHot(false);
    }
  }, [stats, systemAlerts, showToast]);

  // ── Window init ──
  const getWindowDims = async () => {
    try {
      const m = await currentMonitor();
      const screenW = m ? m.size.width / (m.scaleFactor || 1) : 1600;
      const width = Math.min(Math.round(screenW - 20), 1600);
      const x = Math.max(0, Math.round((screenW - width) / 2));
      return { width, x, screenH: m ? m.size.height / (m.scaleFactor || 1) : 900 };
    } catch {
      return { width: 1600, x: 0, screenH: 900 };
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const w = getCurrentWindow();
        winRef.current = w;
        const { width, x } = await getWindowDims();
        await w.setSize(new LogicalSize(width, 96));
        await w.setPosition(new LogicalPosition(x, 0));
      } catch (e) { console.error('barra: posición inicial', e); }
    })();
  }, []);

  // ── Resize on panel/modal toggle ──
  useEffect(() => {
    (async () => {
      try {
        if (!winRef.current) return;
        const { width, x, screenH } = await getWindowDims();
        const height = panel ? 540 : (picker || settings) ? 680 : 96;
        const y = edge === 'bottom' ? Math.round(screenH - height) : 0;
        await winRef.current.setSize(new LogicalSize(width, height));
        await winRef.current.setPosition(new LogicalPosition(x, y));
      } catch (e) {
        console.error('barra: redimensión', e);
        if (panel || picker || settings) showToast('No se pudo abrir: ' + (e?.message || e));
      }
    })();
  }, [panel, picker, settings, edge]);

  // ── Always on top: solo la alerta de sistema lo fuerza ──
  const effectiveAlwaysOnTop = systemHot ? true : alwaysOnTop;
  useEffect(() => {
    if (!winRef.current) return;
    winRef.current.setAlwaysOnTop(effectiveAlwaysOnTop).catch(() => {});
  }, [effectiveAlwaysOnTop]);

  // ── Ocultar mientras otra app está a pantalla completa (salvo alerta) ──
  useEffect(() => {
    if (!winRef.current) return;
    const hide = fullscreenApp && !systemHot;
    if (hide) {
      winRef.current.hide().catch(() => {});
      hiddenRef.current = true;
    } else {
      winRef.current.show().catch(() => {});
      if (!autoHide) hiddenRef.current = false;
    }
  }, [fullscreenApp, systemHot, autoHide]);

  // ── Auto-hide ──
  const hideTimerRef = useRef(null);
  const showBar = useCallback(async () => {
    clearTimeout(hideTimerRef.current);
    try {
      if (!winRef.current) return;
      const { width, x, screenH } = await getWindowDims();
      const y = edge === 'bottom' ? Math.round(screenH - 96) : 0;
      await winRef.current.setSize(new LogicalSize(width, 96));
      await winRef.current.setPosition(new LogicalPosition(x, y));
      hiddenRef.current = false;
    } catch {}
  }, [edge]);

  useEffect(() => {
    if (!autoHide) return;
    const wrap = document.querySelector('.wrap');
    if (!wrap) return;
    const onLeave = () => {
      if (panel || picker || settings) return;
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(async () => {
        try {
          if (!winRef.current) return;
          const { width, x, screenH } = await getWindowDims();
          const y = edge === 'bottom' ? Math.round(screenH - 2) : 0;
          await winRef.current.setSize(new LogicalSize(width, 2));
          await winRef.current.setPosition(new LogicalPosition(x, y));
          hiddenRef.current = true;
        } catch {}
      }, 600);
    };
    wrap.addEventListener('mouseleave', onLeave);
    wrap.addEventListener('mouseenter', showBar);
    return () => {
      wrap.removeEventListener('mouseleave', onLeave);
      wrap.removeEventListener('mouseenter', showBar);
      clearTimeout(hideTimerRef.current);
    };
  }, [autoHide, edge, panel, picker, settings, showBar]);

  // Con la barra oculta, detectar el cursor cerca del borde de la pantalla
  useEffect(() => {
    if (!autoHide) {
      if (hiddenRef.current) showBar();
      return;
    }
    const h = setInterval(async () => {
      if (fullscreenApp || !hiddenRef.current) return;
      try {
        const [, y] = await invoke('get_cursor_position');
        const { screenH } = await getWindowDims();
        const near = edge === 'top' ? y <= 12 : y >= screenH - 12;
        if (near) await showBar();
      } catch {}
    }, 150);
    return () => clearInterval(h);
  }, [autoHide, edge, showBar, fullscreenApp]);

  // ── Close panel on outside click ──
  useEffect(() => {
    const h = e => { if (!panel) return; if (e.target.closest('.panel') || e.target.closest('.dock')) return; setPanel(null); };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, [panel]);

  // ── Drag ──
  const startDrag = e => {
    if (e.target.closest('button, input, textarea')) return;
    try { winRef.current?.startDragging(); } catch {}
  };
  const drop = (e, id) => {
    e.preventDefault();
    const from = dragRef.current;
    if (!from || from === id) return;
    setWidgets(ws => { const copy = [...ws]; const a = copy.indexOf(from), b = copy.indexOf(id); copy.splice(a, 1); copy.splice(b, 0, from); return copy; });
    dragRef.current = null;
  };

  // ── Save config ──
  const saveCal = async () => {
    if (!calConfig.ics_url.trim()) {
      showToast('La URL iCal está vacía; no se ha sobrescrito nada');
      return;
    }
    try {
      await invoke('save_calendar_ics_url', { url: calConfig.ics_url.trim() });
      showToast('URL iCal guardada');
    } catch (e) { showToast('Error: ' + (e?.message || e)); }
  };
  const loadAiModels = async () => {
    try {
      const models = await invoke('list_ai_models');
      setAiModels(models || []);
      setAiModelsError(models?.length ? '' : 'La API devolvió 0 modelos');
    } catch (e) {
      setAiModels([]);
      setAiModelsError(e?.message || String(e));
    }
  };
  const saveAi = async () => {
    try {
      await invoke('save_ai_config', { config: aiConfig });
      showToast('Configuración de IA guardada');
      await loadAiModels();
    } catch (e) { showToast('No se pudo guardar: ' + (e?.message || e)); }
  };

  // ── Chat ──
  const buildContext = useCallback(() => {
    const c = clockParts(new Date()), e = eventInfo(new Date(), nextEvent);
    const pend = tasks.filter(t => !t.done).map(taskLabel);
    const evs = upcomingEvents.slice(0, 5).map(ev => `${ev.title} (${new Date(ev.start).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })})`).join(', ');
    return `Hora local: ${c.time} (${c.date}). Fecha ISO: ${new Date().toISOString()}.\nPróximo evento: ${e.label} a las ${e.hour} (${e.wait}).\nEventos próximos: ${evs || 'ninguno'}.\nTareas pendientes: ${pend.length ? pend.join(', ') : 'ninguna'}.\nNotas: ${notes.split('\n').filter(Boolean).join(' | ') || 'sin notas'}.\nClima: ${weather ? `${weather.temp}° ${weather.desc} en ${weather.city}` : 'sin datos'}.\nNota: si te piden agendar algo y estás en chat general, no digas que lo agendaste tú solo.`;
  }, [tasks, notes, nextEvent, upcomingEvents, weather]);

  const handleBarCommand = useCallback(text => {
    const s = norm(text.toLowerCase().trim());
    if (/\b(barra|dock)\b/.test(s)) {
      if (s.includes('arriba') || s.includes('top')) { setEdge('top'); return 'Barra arriba.'; }
      if (s.includes('abajo') || s.includes('bottom')) { setEdge('bottom'); return 'Barra abajo.'; }
      if (s.includes('grande') || s.includes('agrand')) { setSize('l'); return 'Barra grande.'; }
      if (s.includes('peque') || s.includes('reducir')) { setSize('s'); return 'Barra pequeña.'; }
      if (s.includes('mediano')) { setSize('m'); return 'Barra mediana.'; }
    }
    if (s.includes('tema') || s.includes('modo')) {
      if (s.includes('claro')) { setTheme('light'); return 'Tema claro.'; }
      if (s.includes('oscuro')) { setTheme('dark'); return 'Tema oscuro.'; }
    }
    if (s.includes('modulo')) {
      const mod = Object.entries(MODULES).find(([, m]) => s.includes(norm(m.label.toLowerCase())));
      if (mod && /(ocultar|quitar|sacar|esconder)/.test(s)) { setWidgets(ws => ws.filter(x => x !== mod[0])); return 'Módulo ' + mod[1].label + ' quitado.'; }
      if (mod && /(añadir|agregar|poner|mostrar)/.test(s)) { setWidgets(ws => ws.includes(mod[0]) ? ws : [...ws, mod[0]]); return 'Módulo ' + mod[1].label + ' añadido.'; }
    }
    if (/(pausa|pausar|reproducir|reanudar|play|pause).*(musica|cancion|audio)?|^(pausa|play|pause)$/.test(s)) { controlMedia('play_pause'); return 'Reproducción alternada.'; }
    if (/(siguiente|proxima|pasa).*(cancion|pista|musica)|^(siguiente|next)$/.test(s)) { controlMedia('next'); return 'Saltando a la siguiente pista.'; }
    if (/(anterior|previa).*(cancion|pista|musica)|^(anterior|prev)$/.test(s)) { controlMedia('prev'); return 'Volviendo a la pista anterior.'; }
    if (s.includes('cerrar') && s.includes('tarjeta')) { setPanel(null); return 'Tarjeta cerrada.'; }
    if (/(pomodoro|enfoque|temporizador|timer)/.test(s)) {
      if (/(iniciar|empezar|start|arrancar)/.test(s)) { pomoStart(); return 'Pomodoro iniciado.'; }
      if (/(pausar|parar|pause)/.test(s)) { pomoPause(); return 'Pomodoro pausado.'; }
      if (/(reiniciar|reset)/.test(s)) { pomoReset(); return 'Pomodoro reiniciado.'; }
    }
    return null;
  }, [controlMedia]);

  const handleAddLocalEvent = useCallback((title, startIso) => {
    const added = addLocalEvent(title, startIso);
    showToast(added ? 'Evento agendado: ' + title : 'Ese evento ya está en tu calendario');
    return added;
  }, [addLocalEvent, showToast]);

  const sendChat = useCallback(async text => {
    const t = text.trim(); if (!t) return;
    setChat(c => [...c, { role: 'user', text: t }, { role: 'bot', text: 'Pensando…', typing: true }]);
    setTimeout(async () => {
      const barAnswer = handleBarCommand(t);
      if (barAnswer) {
        setChat(c => { const copy = [...c]; const i = copy.findIndex(m => m.typing); if (i >= 0) copy.splice(i, 1); return [...copy, { role: 'bot', text: barAnswer }]; });
        if (speakRef.current) { speakRef.current = false; speakText(barAnswer); }
        return;
      }

      const openCmd = t.match(/^(?:abrir|abre|lanza|inicia|ejecuta)\s+(.+)/i);
      if (openCmd) {
        const name = openCmd[1].trim();
        let found = findApp(name, appsList);
        if (!found && aiConfig.api_key.trim()) {
          try {
            const raw = await invoke('ask_ai', { prompt: t, context: 'Apps disponibles: ' + appsList.map(a => a.name).slice(0, 250).join(', '), mode: 'app' });
            const m = raw.match(/\{[\s\S]*\}/); const data = m ? JSON.parse(m[0]) : null;
            if (data?.name) found = findApp(data.name, appsList);
          } catch {}
        }
        let answer;
        if (found) {
          try { await invoke('open_app', { path: found.path }); answer = 'Abriendo ' + found.name; }
          catch { answer = 'No pude abrir ' + found.name; }
        } else answer = 'No encontré «' + name + '» en el Menú Inicio.';
        setChat(c => { const copy = [...c]; const i = copy.findIndex(m => m.typing); if (i >= 0) copy.splice(i, 1); return [...copy, { role: 'bot', text: answer }]; });
        if (speakRef.current) { speakRef.current = false; speakText(answer); }
        return;
      }

      const isQuery = /(qué|que|cual|cuál|tengo|próximo|proximo|hay|ver|lista|dime)\b/i.test(t);
      const isSchedule = /(agend|agente|agendarme|agendame|crear evento|añadir evento|poner en el calendario|programar|ponme.*cita|ponme.*reun|nueva cita|nuevo evento)/i.test(t)
        || (!isQuery && /\b(cita|reunión|reunion|evento)\b/i.test(t) && /(mañana|hoy|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|a las|las \d|\d{1,2}\/\d{1,2})/i.test(t));

      if (isSchedule) {
        let evTitle = '', evStart = null;
        if (aiConfig.api_key.trim()) {
          try {
            const raw = await invoke('ask_ai', { prompt: t, context: buildContext(), mode: 'event' });
            const m = raw.match(/\{[\s\S]*\}/);
            const data = m ? JSON.parse(m[0]) : null;
            if (data?.title && data?.start) { const d = new Date(data.start); if (!isNaN(d)) { evTitle = data.title.trim(); evStart = d.toISOString(); } }
          } catch {}
        }
        if (!evStart) {
          const parsedDue = parseTaskTime(t);
          if (parsedDue) {
            evStart = parsedDue;
            evTitle = stripTaskTime(t.replace(/^(?:agendar|agenda|agéndame|agendame|crear evento|añadir evento|programar|ponme)\s*(?:una\s+|un\s+)?(?:cita|reunión|reunion|evento)?\s*(?:de|con|para|:)?\s*/i, '')) || 'Evento agendado';
          }
        }
        let answer;
        if (evTitle && evStart) {
          const duplicate = upcomingEvents.some(ev => {
            const d = new Date(ev.start);
            return norm(ev.title || '').toLowerCase() === norm(evTitle).toLowerCase()
              && !isNaN(d)
              && Math.abs(d.getTime() - new Date(evStart).getTime()) < 15 * 60 * 1000;
          });
          if (duplicate) {
            answer = `«${evTitle}» ya está en tu calendario a las ${new Date(evStart).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}. No lo he duplicado.`;
          } else {
            const added = handleAddLocalEvent(evTitle, evStart);
            answer = added
              ? `He agendado «${evTitle}» para el ${new Date(evStart).toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' })}. Ya aparece en tu módulo Eventos y te avisaré 1 h antes.`
              : `«${evTitle}» ya está en tu calendario. No lo he duplicado.`;
          }
        } else {
          answer = 'Para agendarlo necesito el día y la hora. Prueba por ejemplo: «Agendar dentista mañana a las 10:30».';
        }
        setChat(c => { const copy = [...c]; const i = copy.findIndex(m => m.typing); if (i >= 0) copy.splice(i, 1); return [...copy, { role: 'bot', text: answer }]; });
        if (speakRef.current) { speakRef.current = false; speakText(answer); }
        return;
      }

      const local = respond(t, tasks, notes, new Date(), nextEvent, weather);
      let answer = local.text;
      let taskTitle = local.task, taskDue = local.due;
      if (taskTitle && aiConfig.api_key.trim()) {
        try {
          const raw = await invoke('ask_ai', { prompt: t, context: buildContext(), mode: 'task' });
          const match = raw.match(/\{[\s\S]*\}/); const data = match ? JSON.parse(match[0]) : null;
          if (data?.title) taskTitle = data.title;
          if (data?.due) { const d = new Date(data.due); taskDue = isNaN(d) ? null : d.toISOString(); } else taskDue = null;
        } catch {}
        answer = taskDue ? `Añadida: «${taskTitle}» para el ${new Date(taskDue).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}. Te avisaré 1 h antes.` : `Añadida: «${taskTitle}». Sin hora, no hay aviso.`;
      } else if (!local.task && !local.note && aiConfig.api_key.trim()) {
        try { answer = await invoke('ask_ai', { prompt: t, context: buildContext(), mode: 'chat' }); }
        catch (e) { answer = 'No pude conectar con la API: ' + (e?.message || e) + '\n\nModo local: ' + local.text; }
      }
      setChat(c => { const copy = [...c]; const i = copy.findIndex(m => m.typing); if (i >= 0) copy.splice(i, 1); return [...copy, { role: 'bot', text: answer }]; });
      if (speakRef.current) { speakRef.current = false; speakText(answer); }
      if (taskTitle) setTasks(ts => [...ts, { t: taskTitle, done: false, due: taskDue || null }]);
      if (local.note) setNotes(n => (n.trim() ? n + '\n' : '') + local.note);
    }, 200);
  }, [handleBarCommand, buildContext, appsList, aiConfig, tasks, notes, nextEvent, upcomingEvents, handleAddLocalEvent, weather]);

  // ── Voice ──
  const toggleVoice = async () => {
    if (listening) { recorderRef.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        setListening(false);
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        try {
          const text = await invoke('transcribe_audio', { audio: btoa(binary) });
          if (text?.trim()) { showToast('Escuchado: ' + text); speakRef.current = true; sendChat(text); }
        } catch (e) { showToast('No pude transcribir: ' + (e?.message || e)); }
      };
      recorderRef.current = rec;
      rec.start(); setListening(true);
      showToast('Escuchando… (clic para terminar)');
      setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, 8000);
    } catch { showToast('No se pudo acceder al micrófono'); }
  };

  // ── Render panel ──
  const renderPanel = () => {
    switch (panel) {
      case 'asistente': return <ChatPanel chat={chat} onSend={sendChat} aiEnabled={!!aiConfig.api_key.trim()} />;
      case 'musica':    return <MusicaPanel media={media} onControl={controlMedia} />;
      case 'sistema':   return <SistemaPanel stats={stats} />;
      case 'agenda':    return <AgendaPanel now={now} upcomingEvents={upcomingEvents} onAddLocalEvent={handleAddLocalEvent} onDeleteLocalEvent={deleteLocalEvent} />;
      case 'tareas':    return <TareasPanel tasks={tasks} setTasks={setTasks} onDelete={i => {
        const t = tasks[i];
        if (t?.due) { const key = 't:' + t.t + ':' + t.due; cancel(notifId(key)).catch(() => {}); save('notices', load('notices', []).filter(k => k !== key)); }
        setTasks(ts => ts.filter((_, j) => j !== i));
      }} />;
      case 'notas':      return <NotasPanel notes={notes} setNotes={setNotes} />;
      case 'calendario': return <CalendarioPanel now={now} />;
      case 'buscador':   return <BuscadorPanel apps={appsList} onToast={showToast} />;
      case 'clima':      return <ClimaPanel weather={weather} city={weatherCity} onCity={setWeatherCity} />;
      case 'pomodoro':   return <PomodoroPanel pomo={pomo} onStart={pomoStart} onPause={pomoPause} onReset={pomoReset} onMode={pomoMode} />;
      case 'github':     return <GithubPanel user={githubUser} setUser={setGithubUser} events={ghEvents} recent={ghRecent} error={ghError} label={ghLabel} />;
      case 'limites':    return <LimitesPanel limits={aiLimits} error={limitsError} />;
      default: return null;
    }
  };

  const ajustesProps = {
    edge, setEdge, size, setSize, theme, setTheme,
    calConfig, setCalConfig, aiConfig, setAiConfig,
    onSaveCal: saveCal, onSaveAi: saveAi,
    alwaysOnTop, setAlwaysOnTop, autoHide, setAutoHide,
    weatherCity, setWeatherCity, githubUser, setGithubUser,
    meetingMode, setMeetingMode, systemAlerts, setSystemAlerts,
    aiModels, aiModelsError, onLoadModels: loadAiModels
  };

  return (
    <div className={'app ' + (theme === 'light' ? 'light ' : '') + (size === 's' ? 'size-s ' : '') + (size === 'l' ? 'size-l ' : '')} data-edge={edge}>
      <div className="wrap" style={edge === 'top' ? { top: 0 } : { bottom: 0 }}>
        <AnimatePresence mode="wait">
          {panel && (
            <motion.div
              key={panel}
              initial={{ opacity: 0, y: edge === 'top' ? -14 : 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: edge === 'top' ? -10 : 10, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="panel"
            >
              {renderPanel()}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="dock" data-tauri-drag-region onMouseDown={startDrag}>
          <span className="grip" data-tauri-drag-region onMouseDown={startDrag} title="Arrastrar barra">
            <GripVertical size={16} />
          </span>
          <button className={'tile icon ' + (listening ? 'listening' : '')} onClick={toggleVoice}
            title={listening ? 'Escuchando… clic para terminar' : 'Asistente de voz'}>
            {listening ? <Square size={14} fill="currentColor" /> : <Mic size={17} />}
          </button>
          <div className="sep" data-tauri-drag-region />
          <div className="widgets">
            {widgets.map(id => {
              if (!MODULES[id]) return null;
              const ModIcon = MODULES[id].icon;
              return (
                <motion.button
                  key={id} layout
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                  className={'tile ' + (panel === id ? 'active ' : '') + (id === 'sistema' && systemHot ? 'alert' : '')}
                  data-widget={id} draggable
                  onDragStart={() => dragRef.current = id}
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => drop(e, id)}
                  onClick={() => setPanel(panel === id ? null : id)}
                >
                  <span className="glyph"><ModIcon size={16} /></span>
                  <span className="lines">
                    <span className="t1">
                      {id === 'musica' && media ? media.title : MODULES[id].label}
                    </span>
                    <span className="t2">
                      {id === 'sistema'
                        ? `CPU ${pad(Math.round(stats.cpu))}% · RAM ${pad(Math.round(stats.ram))}% · GPU ${pad(Math.round(stats.gpus?.[0]?.usage || 0))}%`
                        : id === 'musica'
                        ? (media ? `${media.is_playing ? '▶ ' : '❚❚ '}${media.artist || media.app_name}` : 'Sin reproducción')
                        : id === 'tareas'
                        ? `${tasks.filter(t => !t.done).length} ${tasks.filter(t => !t.done).length === 1 ? 'pendiente' : 'pendientes'}`
                        : id === 'agenda'
                        ? eventInfo(now, nextEvent).wait
                        : id === 'asistente'
                        ? (aiConfig.api_key.trim() ? 'IA · en línea' : 'Local · sin envío')
                        : id === 'clima'
                        ? (weather?.error ? weather.error : weather ? `${weather.temp}° · ${weather.desc}` : 'Cargando…')
                        : id === 'pomodoro'
                        ? `${fmtTime(pomo.remaining)} · ${pomo.running ? 'En curso' : pomo.mode === 'focus' ? 'Enfoque' : 'Descanso'}`
                        : id === 'github'
                        ? (githubUser ? `${ghRecent.length} eventos · 24 h` : 'Sin usuario')
                        : id === 'limites'
                        ? (aiLimits ? `Req ${aiLimits.requests_remaining ?? '—'} · Tok ${aiLimits.tokens_remaining ?? '—'}` : limitsError ? 'Sin datos' : 'Cargando…')
                        : ''}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </div>
          <div className="sep" data-tauri-drag-region />
          <div className="dock-actions">
            <button className="ctrl" title="Añadir / quitar módulos" onClick={() => { setPicker(true); setPanel(null); }}>
              <Plus size={16} />
            </button>
            <button className={'ctrl ' + (settings || panel === 'ajustes' ? 'active' : '')}
              title="Ajustes de la barra" onClick={() => { setSettings(true); setPanel(null); }}>
              <Settings size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Picker de módulos */}
      <AnimatePresence>
        {picker && (
          <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={e => { if (e.target === e.currentTarget) setPicker(false); }}>
            <motion.div className="modal picker"
              initial={{ opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}>
              <button className="close" onClick={() => setPicker(false)}><X size={16} /></button>
              <h2>Módulos</h2>
              <div className="sub">Personaliza qué módulos ver en la barra</div>
              <div className="picker-grid">
                {Object.entries(MODULES).map(([id, m]) => {
                  const active = widgets.includes(id);
                  const Icon = m.icon;
                  return (
                    <label key={id} className={'module-card ' + (active ? 'active' : '')}>
                      <input type="checkbox" checked={active}
                        onChange={() => setWidgets(ws => ws.includes(id) ? ws.filter(x => x !== id) : [...ws, id])} />
                      <span className="module-glyph"><Icon size={22} /></span>
                      <span className="module-copy"><strong>{m.label}</strong><small>{m.desc}</small></span>
                    </label>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal de ajustes */}
      <AnimatePresence>
        {settings && (
          <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={e => { if (e.target === e.currentTarget) setSettings(false); }}>
            <motion.div className="modal"
              initial={{ opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}>
              <button className="close" onClick={() => setSettings(false)}><X size={16} /></button>
              <AjustesForm {...ajustesProps} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div className="toast"
            initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }} transition={{ duration: 0.18 }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
