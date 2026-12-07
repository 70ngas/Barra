import React from 'react';
import { Settings } from 'lucide-react';
import { LANGS, t } from '../../i18n/index.js';
import { localizeError } from '../../utils/errors.js';
import { TimeSelects } from '../DateTimeField.jsx';

export default function AjustesForm({
  edge, setEdge, size, setSize, theme, setTheme,
  alwaysOnTop, setAlwaysOnTop, autoHide, setAutoHide,
  calConfig, setCalConfig, aiConfig, setAiConfig,
  onSaveCal, onSaveAi,
  weatherCity, setWeatherCity, githubUser, setGithubUser,
  meetingMode, setMeetingMode, systemAlerts, setSystemAlerts,
  quiet, setQuiet,
  aiModels, aiModelsError, onLoadModels,
  autostart, setAutostart,
  monitors, monitorIndex, setMonitorIndex,
  lang, setLang,
  profiles, saveProfile, applyProfile, resetProfile,
  updater
}) {
  const L = key => t(lang, key);
  const en = lang === 'en';
  const BUILTIN_PROFILES = { trabajo: 'Work', foco: 'Focus', personal: 'Personal', actual: 'Current' };
  const profileLabel = p => (en ? BUILTIN_PROFILES[p.id] || p.label : p.label);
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
      <h2><Settings size={18} color="var(--accent)" /> {L('settingsTitle')}</h2>
      <div className="sub">{en ? 'Behavior, appearance and services' : 'Comportamiento, apariencia y servicios'}</div>

      <p><strong>{L('language')}</strong></p>
      <select aria-label={L('language')} value={lang} onChange={e => setLang(e.target.value)}>
        {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>

      <p><strong>{L('position')}</strong></p>
      <div className="grid">
        <button aria-pressed={edge === 'top'} className={'opt ' + (edge === 'top' ? 'sel' : '')} onClick={() => setEdge('top')}>{L('top')}</button>
        <button aria-pressed={edge === 'bottom'} className={'opt ' + (edge === 'bottom' ? 'sel' : '')} onClick={() => setEdge('bottom')}>{L('bottom')}</button>
      </div>

      <p><strong>{L('size')}</strong></p>
      <div className="grid">
        {[['s', L('small')], ['m', L('medium')], ['l', L('large')]].map(([v, label]) => (
          <button key={v} aria-pressed={size === v} className={'opt ' + (size === v ? 'sel' : '')} onClick={() => setSize(v)}>{label}</button>
        ))}
      </div>

      <p><strong>{L('theme')}</strong></p>
      <div className="grid">
        <button aria-pressed={theme === 'dark'} className={'opt ' + (theme === 'dark' ? 'sel' : '')} onClick={() => setTheme('dark')}>{L('dark')}</button>
        <button aria-pressed={theme === 'light'} className={'opt ' + (theme === 'light' ? 'sel' : '')} onClick={() => setTheme('light')}>{L('light')}</button>
        <button aria-pressed={theme === 'system'} className={'opt ' + (theme === 'system' ? 'sel' : '')} onClick={() => setTheme('system')}>{L('system')}</button>
      </div>

      <p><strong>{en ? 'Window behavior' : 'Comportamiento de la ventana'}</strong></p>
      <div className="grid">
        <button aria-pressed={alwaysOnTop} className={'opt ' + (alwaysOnTop ? 'sel' : '')} onClick={() => setAlwaysOnTop(v => !v)}>
          <span aria-hidden="true">{alwaysOnTop ? '📌 ' : ''}</span>{en ? 'Always on top' : 'Siempre visible'}
        </button>
        <button aria-pressed={autoHide} className={'opt ' + (autoHide ? 'sel' : '')} onClick={() => setAutoHide(v => !v)}>
          <span aria-hidden="true">{autoHide ? '👁 ' : ''}</span>{en ? 'Auto-hide' : 'Auto-ocultar'}
        </button>
      </div>

      <p><strong>{L('monitor')}</strong></p>
      <select aria-label={L('monitor')} value={monitorIndex} onChange={e => setMonitorIndex(Number(e.target.value))}>
        <option value={-1}>{L('autoMonitor')}</option>
        {(monitors || []).map(m => <option key={m.id} value={m.id}>{m.name}{m.primary ? ` (${L('primary')})` : ''} · {m.width}×{m.height}</option>)}
      </select>

      <p><strong>{en ? 'Dock profiles' : 'Perfiles de la barra'}</strong></p>
      <div className="grid">
        {(profiles || []).map(p => (
          <button key={p.id} className="opt" onClick={() => applyProfile(p.id)}>{profileLabel(p)}</button>
        ))}
      </div>
      <div className="foot">
        <button onClick={() => saveProfile('actual', en ? 'Current' : 'Actual')}>{en ? 'Save current' : 'Guardar actual'}</button>
        <button onClick={resetProfile}>{en ? 'Reset' : 'Restablecer'}</button>
      </div>

      <p><strong>{L('start')}</strong></p>
      <div className="grid">
        <button aria-pressed={autostart} className={'opt ' + (autostart ? 'sel' : '')} onClick={() => setAutostart(v => !v)}>
          <span aria-hidden="true">{autostart ? '✓ ' : ''}</span>{L('startWithWindows')}
        </button>
      </div>

      <p><strong>{L('shortcuts')}</strong></p>
      <div className="aihint">{L('shortcutsHint')}</div>

      <p><strong>{L('automations')}</strong></p>
      <div className="grid">
        <button aria-pressed={meetingMode} className={'opt ' + (meetingMode ? 'sel' : '')} onClick={() => setMeetingMode(v => !v)}>
          <span aria-hidden="true">{meetingMode ? '✓ ' : ''}</span>{L('meetingMode')}
        </button>
        <button aria-pressed={systemAlerts} className={'opt ' + (systemAlerts ? 'sel' : '')} onClick={() => setSystemAlerts(v => !v)}>
          <span aria-hidden="true">{systemAlerts ? '✓ ' : ''}</span>{L('systemAlerts')}
        </button>
      </div>
      <div className="aihint">
        {en
          ? 'Meeting mode pauses music 5 min before an event. Proactive reminders and system alerts keep the bar aware.'
          : 'Modo Reunión pausa la música 5 min antes de un evento. Los recordatorios proactivos y la alerta de sistema mantienen la barra atenta.'}
      </div>

      <p><strong>{en ? 'Quiet hours' : 'Horas de silencio'}</strong></p>
      <div className="grid">
        <button aria-pressed={!!quiet.enabled} className={'opt ' + (quiet.enabled ? 'sel' : '')} onClick={() => setQuiet(q => ({ ...q, enabled: !q.enabled }))}>
          <span aria-hidden="true">{quiet.enabled ? '🌙 ' : ''}</span>{en ? 'Quiet hours on' : 'Silencio activo'}
        </button>
      </div>
      <div className="aihint">
        {en ? 'Alerts wait in a queue until the period ends, or until you open them.' : 'Los avisos esperan en cola hasta que termina la franja o hasta que los abres.'}
      </div>
      <div className="quiet-times">
        <label>{en ? 'From' : 'Desde'}
          <TimeSelects value={quiet.start} onChange={v => setQuiet(q => ({ ...q, start: v }))} lang={lang} />
        </label>
        <label>{en ? 'To' : 'Hasta'}
          <TimeSelects value={quiet.end} onChange={v => setQuiet(q => ({ ...q, end: v }))} lang={lang} />
        </label>
      </div>

      <p><strong>{L('services')}</strong></p>
      <div className="aihint">
        {en ? 'City for weather and GitHub user for public activity' : 'Ciudad para el clima y usuario para actividad pública de GitHub'}
      </div>
      <input type="text" placeholder={en ? 'City' : 'Ciudad'} aria-label={en ? 'City' : 'Ciudad'} value={weatherCity} onChange={e => setWeatherCity(e.target.value)} />
      <input type="text" placeholder={en ? 'GitHub username' : 'Usuario de GitHub'} aria-label={en ? 'GitHub username' : 'Usuario de GitHub'} value={githubUser} onChange={e => setGithubUser(e.target.value)} />

      <p><strong>{en ? 'Calendar (iCal)' : 'Calendario (iCal)'}</strong></p>
      <div className="aihint">
        {calConfig.ics_url ? L('icsConfigured') : L('icsMissing')}
        <br />Google Calendar → ⚙ → {en ? 'calendar settings → Secret iCal address' : 'Ajustes de tu calendario → Dirección secreta en formato iCal'}
      </div>
      <input type="text" placeholder={en ? 'iCal URL' : 'URL iCal'} aria-label={en ? 'iCal URL' : 'URL iCal'} value={calConfig.ics_url} onChange={e => setCalConfig(c => ({ ...c, ics_url: e.target.value }))} />
      <div className="foot"><button onClick={onSaveCal}>{L('saveIcs')}</button></div>

      <p><strong>{L('aiProvider')}</strong></p>
      <div className="aihint">{L('aiHint')}</div>
      <input type="password" placeholder={L('apiKey')} aria-label={L('apiKey')} value={aiConfig.api_key} onChange={e => setAiConfig(c => ({ ...c, api_key: e.target.value }))} />
      <input type="text" placeholder={L('baseUrl')} aria-label={L('baseUrl')} value={aiConfig.base_url} onChange={e => setAiConfig(c => ({ ...c, base_url: e.target.value }))} />
      <div className="aihint">{L('models')}</div>
      <div className="foot"><button onClick={onSaveAi}>{L('saveAi')}</button></div>
      {aiModelsError && <div className="aihint" role="alert" style={{ color: 'var(--danger)' }}><span aria-hidden="true">⚠ </span>{L('error')}: {localizeError(aiModelsError, lang)}</div>}
      <select aria-label={L('models')} value={aiConfig.model} onChange={e => setAiConfig(c => ({ ...c, model: e.target.value }))}>
        <option value="">— {en ? 'choose model' : 'elegir modelo'} —</option>
        {(aiModels || []).map(m => <option key={m} value={m}>{m}</option>)}
        {aiConfig.model && !(aiModels || []).includes(aiConfig.model) && <option value={aiConfig.model}>{aiConfig.model} ({en ? 'current' : 'actual'})</option>}
      </select>
      <div className="aihint">{L('sttModels')} ({sttModels.length})</div>
      <select aria-label={L('sttModels')} value={aiConfig.stt_model} onChange={e => setAiConfig(c => ({ ...c, stt_model: e.target.value }))}>
        <option value="">— {en ? 'choose voice model' : 'elegir modelo de voz'} —</option>
        {sttModels.map(m => <option key={m} value={m}>{m}</option>)}
        {aiConfig.stt_model && !sttModels.includes(aiConfig.stt_model) && <option value={aiConfig.stt_model}>{aiConfig.stt_model} ({en ? 'current' : 'actual'})</option>}
      </select>
      <input type="text" placeholder={L('sttManual')} aria-label={L('sttManual')} value={aiConfig.stt_model} onChange={e => setAiConfig(c => ({ ...c, stt_model: e.target.value }))} />
      <div className="aihint">{en ? 'Voice provider (leave blank to use the same as chat)' : 'Proveedor de voz (vacío = el mismo del chat)'}</div>
      <input type="text" placeholder={en ? 'Voice provider URL' : 'URL del proveedor de voz'} aria-label={en ? 'Voice provider URL' : 'URL del proveedor de voz'} value={aiConfig.stt_base_url || ''} onChange={e => setAiConfig(c => ({ ...c, stt_base_url: e.target.value }))} />
      <input type="password" placeholder={en ? 'Voice API key' : 'Clave API de voz'} aria-label={en ? 'Voice API key' : 'Clave API de voz'} value={aiConfig.stt_api_key || ''} onChange={e => setAiConfig(c => ({ ...c, stt_api_key: e.target.value }))} />
      <p><strong>{en ? "Wen's voice" : 'La voz de Wen'}</strong></p>
      <div className="aihint">{en ? 'Voice and rhythm for spoken replies' : 'Voz y ritmo de las respuestas habladas'}</div>
      <select aria-label={en ? 'Voice' : 'Voz'} value={aiConfig.tts_voice || 'es-ES-XimenaNeural'} onChange={e => setAiConfig(c => ({ ...c, tts_voice: e.target.value }))}>
        <option value="es-ES-XimenaNeural">Ximena · natural</option>
        <option value="es-ES-ElviraNeural">{en ? 'Elvira · warm' : 'Elvira · cálida'}</option>
        <option value="es-ES-AlvaroNeural">{en ? 'Álvaro · deep' : 'Álvaro · grave'}</option>
      </select>
      <select aria-label={en ? 'Speech rate' : 'Ritmo de la voz'} value={aiConfig.tts_rate || '-8%'} onChange={e => setAiConfig(c => ({ ...c, tts_rate: e.target.value }))}>
        <option value="-15%">{en ? 'Calm' : 'Tranquilo'}</option>
        <option value="-8%">{en ? 'Natural' : 'Natural'}</option>
        <option value="+0%">{en ? 'Normal' : 'Normal'}</option>
        <option value="+10%">{en ? 'Brisk' : 'Ágil'}</option>
      </select>
      <select aria-label={en ? 'Voice pitch' : 'Tono de la voz'} value={aiConfig.tts_pitch || '+0Hz'} onChange={e => setAiConfig(c => ({ ...c, tts_pitch: e.target.value }))}>
        <option value="-3Hz">{en ? 'Lower' : 'Más grave'}</option>
        <option value="+0Hz">{en ? 'Natural' : 'Natural'}</option>
        <option value="+3Hz">{en ? 'Brighter' : 'Más clara'}</option>
      </select>
      <div className="aihint">{L('sttLanguage')}</div>
      <select aria-label={L('sttLanguage')} value={aiConfig.language} onChange={e => setAiConfig(c => ({ ...c, language: e.target.value }))}>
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

      <p><strong>{en ? 'Updates' : 'Actualizaciones'}</strong></p>
      <div className="aihint" role="status" aria-live="polite">
        {en ? `Installed version ${updater.currentVersion || '—'}` : `Versión instalada ${updater.currentVersion || '—'}`}
        {updater.status === 'checking' && (en ? ' · checking…' : ' · comprobando…')}
        {updater.status === 'uptodate' && (en ? ' · up to date' : ' · al día')}
        {updater.status === 'available' && (en ? ` · ${updater.version} available` : ` · ${updater.version} disponible`)}
        {updater.status === 'downloading' && (en ? ` · downloading ${updater.progress}%` : ` · descargando ${updater.progress}%`)}
        {updater.status === 'installing' && (en ? ' · installing, Barra will restart' : ' · instalando, Barra se reiniciará')}
        {updater.status === 'error' && (en ? ' · could not check' : ' · no se pudo comprobar')}
      </div>
      <div className="foot">
        <button onClick={() => updater.check()}
          disabled={updater.status === 'checking' || updater.status === 'downloading' || updater.status === 'installing'}>
          {en ? 'Check for updates' : 'Buscar actualizaciones'}
        </button>
        {updater.status === 'available' && (
          <button onClick={() => updater.install()}>{en ? `Install ${updater.version}` : `Instalar ${updater.version}`}</button>
        )}
      </div>
      {updater.error && (
        <div className="aihint" role="alert" style={{ color: 'var(--danger)' }}>
          <span aria-hidden="true">⚠ </span>{updater.error}
        </div>
      )}
    </>
  );
}
