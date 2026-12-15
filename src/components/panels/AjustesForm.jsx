import React, { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { LANGS, t } from '../../i18n/index.js';
import { load, save } from '../../utils/helpers.js';
import { localizeError } from '../../utils/errors.js';
import { TimeSelects } from '../DateTimeField.jsx';

export default function AjustesForm({
  edge, setEdge, size, setSize, theme, setTheme,
  alwaysOnTop, setAlwaysOnTop, autoHide, setAutoHide,
  calConfig, setCalConfig, aiConfig, setAiConfig,
  onSaveCal, onSaveAi, onTestVoice,
  weatherCity, setWeatherCity, githubUser, setGithubUser,
  meetingMode, setMeetingMode, systemAlerts, setSystemAlerts,
  quiet, setQuiet,
  aiModels, aiModelsError, sttModels,
  whisperModels = [], whisperModel, setWhisperModel, downloadingModel = '',
  onDownloadModel, onRefreshModels,
  autostart, setAutostart,
  monitors, monitorIndex, setMonitorIndex,
  lang, setLang,
  profiles, saveProfile, applyProfile, resetProfile,
  updater,
  showToast
}) {
  const L = key => t(lang, key);
  const [wenName, setWenName] = useState('');
  const [phononReady, setPhononReady] = useState(false);
  const [hfToken, setHfToken] = useState('');
  const [phononBusy, setPhononBusy] = useState(false);
  useEffect(() => { invoke('phonon_model_status').then(setPhononReady).catch(() => {}); }, []);
  useEffect(() => { invoke('get_wen_name').then(n => setWenName(n || '')).catch(() => {}); }, []);
  const saveWenName = value => {
    setWenName(value);
    invoke('set_wen_name', { name: value }).catch(() => {});
  };
  const en = lang === 'en';
  const BUILTIN_PROFILES = { trabajo: 'Work', foco: 'Focus', personal: 'Personal', actual: 'Current' };
  const profileLabel = p => (en ? BUILTIN_PROFILES[p.id] || p.label : p.label);

  return (
    <>
      <h2><Settings size={18} color="var(--accent)" /> {L('settingsTitle')}</h2>
      <div className="sub">{en ? 'Behavior, appearance and services' : 'Comportamiento, apariencia y servicios'}</div>

      <section className="settings-section">
        <h3 className="sec-title">{L('secBarra')}</h3>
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
      </section>

      <section className="settings-section">
        <h3 className="sec-title">{L('secDatos')}</h3>
        <p><strong>{L('services')}</strong></p>
        <div className="aihint">
          {en ? 'City for weather and GitHub user for public activity' : 'Ciudad para el clima y usuario para actividad pública de GitHub'}
        </div>
        <input type="text" placeholder={en ? 'City' : 'Ciudad'} aria-label={en ? 'City' : 'Ciudad'} value={weatherCity} onChange={e => setWeatherCity(e.target.value)} />
        <input type="text" placeholder={en ? 'GitHub username' : 'Usuario de GitHub'} aria-label={en ? 'GitHub username' : 'Usuario de GitHub'} value={githubUser} onChange={e => setGithubUser(e.target.value)} />
        <p><strong>{en ? 'What Wen calls you' : 'Cómo te llama Wen'}</strong></p>
        <div className="aihint">
          {en ? 'Optional. Leave it empty and Wen will not use any name.' : 'Opcional. Déjalo vacío y Wen no usará ningún nombre.'}
        </div>
        <input type="text" maxLength={40} placeholder={en ? 'Your name' : 'Tu nombre'} aria-label={en ? 'What Wen calls you' : 'Cómo te llama Wen'} value={wenName} onChange={e => saveWenName(e.target.value)} />
        <p><strong>{en ? 'Calendar (iCal)' : 'Calendario (iCal)'}</strong></p>
        <div className="aihint">
          {calConfig.ics_url ? L('icsConfigured') : L('icsMissing')}
          <br />Google Calendar → ⚙ → {en ? 'calendar settings → Secret iCal address' : 'Ajustes de tu calendario → Dirección secreta en formato iCal'}
        </div>
        <input type="text" placeholder={en ? 'iCal URL' : 'URL iCal'} aria-label={en ? 'iCal URL' : 'URL iCal'} value={calConfig.ics_url} onChange={e => setCalConfig(c => ({ ...c, ics_url: e.target.value }))} />
        <div className="foot"><button onClick={onSaveCal}>{L('saveIcs')}</button></div>
      </section>

      <section className="settings-section">
        <h3 className="sec-title">{L('secCerebro')}</h3>
        <p><strong>{L('aiProvider')}</strong></p>
      <div className="aihint">{L('aiHint')}</div>
      <input type="password" placeholder={L('apiKey')} aria-label={L('apiKey')} value={aiConfig.api_key} onChange={e => setAiConfig(c => ({ ...c, api_key: e.target.value }))} />
      <input type="text" placeholder={L('baseUrl')} aria-label={L('baseUrl')} value={aiConfig.base_url} onChange={e => setAiConfig(c => ({ ...c, base_url: e.target.value }))} />
      <div className="aihint">{L('models')}</div>
      {aiModelsError && <div className="aihint" role="alert" style={{ color: 'var(--danger)' }}><span aria-hidden="true">⚠ </span>{L('error')}: {localizeError(aiModelsError, lang)}</div>}
      <input
        type="text"
        list="ai-model-choices"
        aria-label={L('models')}
        placeholder={en ? 'Type or choose a model' : 'Escribe o elige un modelo'}
        value={aiConfig.model || ''}
        onChange={e => setAiConfig(c => ({ ...c, model: e.target.value }))}
      />
      <datalist id="ai-model-choices">
        {(aiModels || []).map(m => <option key={m} value={m} />)}
      </datalist>
        <div className="foot"><button onClick={onSaveAi}>{L('saveAi')}</button></div>
      </section>

      <section className="settings-section">
        <h3 className="sec-title">{L('secVoz')}</h3>
        <p><strong>{en ? 'Voice recognition (API or local)' : 'Reconocimiento de voz (API o local)'}</strong></p>
      <div className="aihint">{L('sttModels')} ({sttModels.length})</div>
      {sttModels.length === 0 && (
        <div className="aihint">
          {en
            ? 'Your API does not include voice models: local Whisper or browser dictation will be used unless you set a voice provider or type a model.'
            : 'Tu API no incluye modelos de voz: se usará voz local (Whisper o navegador) salvo que configures otro proveedor o escribas el modelo.'}
        </div>
      )}
      <input
        type="text"
        list="stt-model-choices"
        aria-label={L('sttModels')}
        placeholder={en ? 'Type or choose a voice model' : 'Escribe o elige un modelo de voz'}
        value={aiConfig.stt_model || ''}
        onChange={e => setAiConfig(c => ({ ...c, stt_model: e.target.value }))}
      />
      <datalist id="stt-model-choices">
        {sttModels.map(m => <option key={m} value={m} />)}
      </datalist>
      <div className="aihint">{en ? 'Voice provider (leave blank to use the same as chat)' : 'Proveedor de voz (vacío = el mismo del chat)'}</div>
      <input type="text" placeholder={en ? 'Voice provider URL' : 'URL del proveedor de voz'} aria-label={en ? 'Voice provider URL' : 'URL del proveedor de voz'} value={aiConfig.stt_base_url || ''} onChange={e => setAiConfig(c => ({ ...c, stt_base_url: e.target.value }))} />
      <input type="password" placeholder={en ? 'Voice API key' : 'Clave API de voz'} aria-label={en ? 'Voice API key' : 'Clave API de voz'} value={aiConfig.stt_api_key || ''} onChange={e => setAiConfig(c => ({ ...c, stt_api_key: e.target.value }))} />
      <div className="aihint">{L('sttLanguage')}</div>
      <select aria-label={L('sttLanguage')} value={aiConfig.language} onChange={e => setAiConfig(c => ({ ...c, language: e.target.value }))}>
        <option value="">{en ? 'Automatic' : 'Automática'}</option>
        <option value="es">Español (es)</option>
        <option value="en">English (en)</option>
        <option value="fr">Français (fr)</option>
        <option value="de">Deutsch (de)</option>
        <option value="pt">Português (pt)</option>
        <option value="it">Italiano (it)</option>
        <option value="ca">Català (ca)</option>
        <option value="gl">Galego (gl)</option>
      </select>

      <p><strong>{en ? 'Local voice (Whisper)' : 'Voz local (Whisper)'}</strong></p>
      <div className="aihint">
        {en ? 'Transcribes on this PC, no API or key needed. Downloads once.' : 'Transcribe en este equipo, sin API ni clave. Se descarga una sola vez.'}
      </div>
      <div className="grid">
        {whisperModels.map(m => (
          <button key={m.id} aria-pressed={whisperModel === m.id && m.installed}
            className={'opt ' + (whisperModel === m.id && m.installed ? 'sel' : '')}
            title={`${m.id} · ${m.size_mb} MB · ${m.description}`}
            disabled={!!downloadingModel}
            onClick={() => {
              if (m.installed) { setWhisperModel(m.id); save('whisper_model', m.id); }
              else onDownloadModel(m.id);
            }}>
            {downloadingModel === m.id ? (en ? 'Downloading…' : 'Descargando…') : `${m.id}${m.installed ? ' ✓' : ' ↓'}`}
          </button>
        ))}
      </div>
      <div className="aihint">
        {en ? 'The model is released after each transcription so it does not stay in memory.' : 'El modelo se libera al terminar cada transcripción para no dejarla en memoria.'}
      </div>
      <p><strong>{en ? "Wen's voice (edge-tts & browser)" : 'La voz de Wen (edge-tts y navegador)'}</strong></p>
      <div className="aihint">
        {en ? 'Uses natural Edge voices locally and falls back to the browser voice if offline.' : 'Usa voces naturales de Edge y recurre a la voz del navegador como respaldo local.'}
      </div>
      <select aria-label={en ? 'Voice' : 'Voz'} value={aiConfig.tts_voice || 'es-ES-XimenaNeural'} onChange={e => setAiConfig(c => ({ ...c, tts_voice: e.target.value }))}>
        <option value="es-ES-XimenaNeural">Ximena · natural (es-ES)</option>
        <option value="phonon-noa">Noa · local sin API (Phonon)</option>
        <option value="es-ES-ElviraNeural">{en ? 'Elvira · warm (es-ES)' : 'Elvira · cálida (es-ES)'}</option>
        <option value="es-ES-AlvaroNeural">{en ? 'Álvaro · deep (es-ES)' : 'Álvaro · grave (es-ES)'}</option>
        <option value="en-US-AriaNeural">Aria · natural (en-US)</option>
        <option value="en-GB-SoniaNeural">Sonia · natural (en-GB)</option>
        <option value="browser">{en ? 'Browser voice only' : 'Solo voz del navegador'}</option>
      </select>
      {aiConfig.tts_voice === 'phonon-noa' && !phononReady && (
        <>
          <div className="aihint">
            {en ? 'Noa runs on this PC. Accept the model terms at huggingface.co/gradium/phonon-40m-es, create a Read token and paste it once; it is not stored.' : 'Noa funciona en este equipo. Acepta los términos del modelo en huggingface.co/gradium/phonon-40m-es, crea un token Read y pégalo una vez; no se guarda.'}
          </div>
          <input type="password" value={hfToken} onChange={e => setHfToken(e.target.value)}
            placeholder={en ? 'Hugging Face token' : 'Token de Hugging Face'} />
          <button type="button" disabled={phononBusy || !hfToken.trim()} onClick={async () => {
            setPhononBusy(true);
            try {
              await invoke('download_phonon_model', { token: hfToken });
              setPhononReady(true); setHfToken('');
              showToast?.(en ? 'Noa model downloaded' : 'Modelo de Noa descargado');
            } catch (e) { showToast?.(String(e)); }
            setPhononBusy(false);
          }}>{phononBusy ? (en ? 'Downloading…' : 'Descargando…') : (en ? 'Download Noa model (75 MB)' : 'Descargar modelo de Noa (75 MB)')}</button>
        </>
      )}
      {aiConfig.tts_voice === 'phonon-noa' && phononReady && (
        <div className="aihint">{en ? 'Noa model ready on this PC.' : 'Modelo de Noa listo en este equipo.'}</div>
      )}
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
      <div className="foot">
        <button type="button" onClick={onTestVoice}>{en ? 'Test voice' : 'Probar voz'}</button>
        <button type="button" onClick={onSaveAi}>{en ? 'Save AI & voice' : 'Guardar IA y voz'}</button>
      </div>
      </section>

      <section className="settings-section">
        <h3 className="sec-title">{L('secActualizaciones')}</h3>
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
      </section>
    </>
  );
}
