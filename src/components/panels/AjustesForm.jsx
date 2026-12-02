import React from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Settings } from 'lucide-react';
import { LANGS, t } from '../../i18n/index.js';

export default function AjustesForm({
  edge, setEdge, size, setSize, theme, setTheme,
  alwaysOnTop, setAlwaysOnTop, autoHide, setAutoHide,
  calConfig, setCalConfig, aiConfig, setAiConfig,
  onSaveCal, onSaveAi,
  weatherCity, setWeatherCity, githubUser, setGithubUser,
  meetingMode, setMeetingMode, systemAlerts, setSystemAlerts,
  aiModels, aiModelsError, onLoadModels,
  autostart, setAutostart,
  monitors, monitorIndex, setMonitorIndex,
  lang, setLang,
  profiles, saveProfile, applyProfile, resetProfile
}) {
  const L = key => t(lang, key);
  const en = lang === 'en';
  const detected = (aiModels || []).filter(m => /whisper|transcribe|speech|audio/i.test(m));
  const base = (aiConfig.base_url || '').toLowerCase();
  const fallbackStt = base.includes('groq')
    ? ['whisper-large-v3-turbo', 'whisper-large-v3']
    : base.includes('openai.com')
    ? ['gpt-4o-mini-transcribe', 'gpt-4o-transcribe', 'whisper-1']
    : ['whisper-1', 'whisper-large-v3-turbo'];
  const sttModels = detected.length ? detected : fallbackStt;

  return (
    <>
      <h3><Settings size={18} color="var(--accent)" /> {L('settingsTitle')}</h3>
      <div className="sub">{en ? 'Behavior, appearance and services' : 'Comportamiento, apariencia y servicios'}</div>

      <p><strong>{L('language')}</strong></p>
      <select value={lang} onChange={e => setLang(e.target.value)}>
        {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>

      <p><strong>{L('position')}</strong></p>
      <div className="grid">
        <button className={'opt ' + (edge === 'top' ? 'sel' : '')} onClick={() => setEdge('top')}>{L('top')}</button>
        <button className={'opt ' + (edge === 'bottom' ? 'sel' : '')} onClick={() => setEdge('bottom')}>{L('bottom')}</button>
      </div>

      <p><strong>{L('size')}</strong></p>
      <div className="grid">
        {[['s', L('small')], ['m', L('medium')], ['l', L('large')]].map(([v, label]) => (
          <button key={v} className={'opt ' + (size === v ? 'sel' : '')} onClick={() => setSize(v)}>{label}</button>
        ))}
      </div>

      <p><strong>{L('theme')}</strong></p>
      <div className="grid">
        <button className={'opt ' + (theme === 'dark' ? 'sel' : '')} onClick={() => setTheme('dark')}>{L('dark')}</button>
        <button className={'opt ' + (theme === 'light' ? 'sel' : '')} onClick={() => setTheme('light')}>{L('light')}</button>
      </div>

      <p><strong>{en ? 'Window behavior' : 'Comportamiento de la ventana'}</strong></p>
      <div className="grid">
        <button className={'opt ' + (alwaysOnTop ? 'sel' : '')} onClick={() => setAlwaysOnTop(v => !v)}>
          {alwaysOnTop ? '📌 ' : ''}{en ? 'Always on top' : 'Siempre visible'}
        </button>
        <button className={'opt ' + (autoHide ? 'sel' : '')} onClick={() => setAutoHide(v => !v)}>
          {autoHide ? '👁 ' : ''}{en ? 'Auto-hide' : 'Auto-ocultar'}
        </button>
      </div>

      <p><strong>{L('monitor')}</strong></p>
      <select value={monitorIndex} onChange={e => setMonitorIndex(Number(e.target.value))}>
        <option value={-1}>{L('autoMonitor')}</option>
        {(monitors || []).map(m => <option key={m.id} value={m.id}>{m.name}{m.primary ? ` (${L('primary')})` : ''} · {m.width}×{m.height}</option>)}
      </select>

      <p><strong>{en ? 'Dock profiles' : 'Perfiles de la barra'}</strong></p>
      <div className="grid">
        {(profiles || []).map(p => (
          <button key={p.id} className="opt" onClick={() => applyProfile(p.id)}>{p.label}</button>
        ))}
      </div>
      <div className="foot">
        <button onClick={() => saveProfile('actual', en ? 'Current' : 'Actual')}>{en ? 'Save current' : 'Guardar actual'}</button>
        <button onClick={resetProfile}>{en ? 'Reset' : 'Restablecer'}</button>
      </div>

      <p><strong>{L('start')}</strong></p>
      <div className="grid">
        <button className={'opt ' + (autostart ? 'sel' : '')} onClick={() => setAutostart(v => !v)}>
          {autostart ? '✓ ' : ''}{L('startWithWindows')}
        </button>
      </div>

      <p><strong>{L('shortcuts')}</strong></p>
      <div className="aihint">{L('shortcutsHint')}</div>

      <p><strong>{L('automations')}</strong></p>
      <div className="grid">
        <button className={'opt ' + (meetingMode ? 'sel' : '')} onClick={() => setMeetingMode(v => !v)}>
          {meetingMode ? '✓ ' : ''}{L('meetingMode')}
        </button>
        <button className={'opt ' + (systemAlerts ? 'sel' : '')} onClick={() => setSystemAlerts(v => !v)}>
          {systemAlerts ? '✓ ' : ''}{L('systemAlerts')}
        </button>
      </div>
      <div className="aihint">
        {en
          ? 'Meeting mode pauses music 5 min before an event. Proactive reminders and system alerts keep the bar aware.'
          : 'Modo Reunión pausa la música 5 min antes de un evento. Los recordatorios proactivos y la alerta de sistema mantienen la barra atenta.'}
      </div>

      <p><strong>{L('services')}</strong></p>
      <div className="aihint">
        {en ? 'City for weather and GitHub user for public activity' : 'Ciudad para el clima y usuario para actividad pública de GitHub'}
      </div>
      <input type="text" placeholder={en ? 'City (e.g. Madrid)' : 'Ciudad (ej. Madrid)'} value={weatherCity} onChange={e => setWeatherCity(e.target.value)} />
      <input type="text" placeholder={en ? 'GitHub username' : 'Usuario de GitHub'} value={githubUser} onChange={e => setGithubUser(e.target.value)} />

      <p><strong>{en ? 'Calendar (iCal)' : 'Calendario (iCal)'}</strong></p>
      <div className="aihint">
        {calConfig.ics_url ? L('icsConfigured') : L('icsMissing')}
        <br />Google Calendar → ⚙ → {en ? 'calendar settings → Secret iCal address' : 'Ajustes de tu calendario → Dirección secreta en formato iCal'}
      </div>
      <input type="text" placeholder="https://calendar.google.com/calendar/ical/..." value={calConfig.ics_url} onChange={e => setCalConfig(c => ({ ...c, ics_url: e.target.value }))} />
      <div className="foot"><button onClick={onSaveCal}>{L('saveIcs')}</button></div>

      <p><strong>{L('aiProvider')}</strong></p>
      <div className="aihint">{L('aiHint')}</div>
      <input type="password" placeholder={L('apiKey')} value={aiConfig.api_key} onChange={e => setAiConfig(c => ({ ...c, api_key: e.target.value }))} />
      <input type="text" placeholder={L('baseUrl')} value={aiConfig.base_url} onChange={e => setAiConfig(c => ({ ...c, base_url: e.target.value }))} />
      <div className="aihint">{L('models')}</div>
      <div className="foot"><button onClick={onSaveAi}>{L('saveAi')}</button></div>
      {aiModelsError && <div className="aihint" style={{ color: '#f87171' }}>{L('error')}: {aiModelsError}</div>}
      <select value={aiConfig.model} onChange={e => setAiConfig(c => ({ ...c, model: e.target.value }))}>
        <option value="">— {en ? 'choose model' : 'elegir modelo'} —</option>
        {(aiModels || []).map(m => <option key={m} value={m}>{m}</option>)}
        {aiConfig.model && !(aiModels || []).includes(aiConfig.model) && <option value={aiConfig.model}>{aiConfig.model} ({en ? 'current' : 'actual'})</option>}
      </select>
      <div className="aihint">{L('sttModels')} ({sttModels.length})</div>
      <select value={aiConfig.stt_model} onChange={e => setAiConfig(c => ({ ...c, stt_model: e.target.value }))}>
        <option value="">— {en ? 'choose voice model' : 'elegir modelo de voz'} —</option>
        {sttModels.map(m => <option key={m} value={m}>{m}</option>)}
        {aiConfig.stt_model && !sttModels.includes(aiConfig.stt_model) && <option value={aiConfig.stt_model}>{aiConfig.stt_model} ({en ? 'current' : 'actual'})</option>}
      </select>
      <input type="text" placeholder={L('sttManual')} value={aiConfig.stt_model} onChange={e => setAiConfig(c => ({ ...c, stt_model: e.target.value }))} />
      <div className="aihint">{en ? 'Voice provider (leave blank to use the same as chat)' : 'Proveedor de voz (vacío = el mismo del chat)'}</div>
      <input type="text" placeholder="https://api.openai.com/v1" value={aiConfig.stt_base_url || ''} onChange={e => setAiConfig(c => ({ ...c, stt_base_url: e.target.value }))} />
      <input type="password" placeholder={en ? 'Voice API key (optional)' : 'Clave API de voz (opcional)'} value={aiConfig.stt_api_key || ''} onChange={e => setAiConfig(c => ({ ...c, stt_api_key: e.target.value }))} />
      <div className="aihint">{L('sttLanguage')}</div>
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
      <div className="foot"><button onClick={onLoadModels}>{L('loadModels')}</button></div>

      <p><strong>{en ? 'Voice test' : 'Prueba de voz'}</strong></p>
      <div className="foot">
        <button onClick={() => invoke('speak', { text: en ? 'Hello, I am Barra' : 'Hola, soy Barra' })
          .then(() => alert(en ? 'Voice command OK' : 'Comando de voz OK'))
          .catch(e => alert((en ? 'Voice error: ' : 'Error de voz: ') + (e?.message || e)))}>
          {en ? 'Test voice' : 'Probar voz'}
        </button>
        <button onClick={async () => {
          const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
          let mic = 'no';
          try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); mic = 'yes'; s.getTracks().forEach(t => t.stop()); } catch (e) { mic = 'error: ' + e.message; }
          alert('MediaRecorder=' + (window.MediaRecorder ? 'yes' : 'no') + '\nWebSpeech=' + (SR ? 'yes' : 'no') + '\nMic=' + mic);
        }}>
          {en ? 'Test mic' : 'Probar mic'}
        </button>
      </div>
    </>
  );
}
