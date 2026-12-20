import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow, currentMonitor, LogicalSize, LogicalPosition } from '@tauri-apps/api/window';
import { isPermissionGranted, requestPermission } from '@tauri-apps/plugin-notification';
import { motion, AnimatePresence } from 'framer-motion';
import { GripVertical, Square, Type, Plus, Settings, X, Trash2, Bell, ArrowDownToLine, RefreshCw, Mic, PhoneOff, Keyboard } from 'lucide-react';

import { MODULES, DEFAULT_WIDGETS } from './modules.js';
import { buildAgendaItems } from './utils/agenda.js';
import { localizeError, spokenApiError } from './utils/errors.js';
import { chatModelsOnly, voiceModelsOnly } from './utils/models.js';
import { startPcmCapture, pcmToBase64, pcmToWavBase64 } from './utils/audio.js';
import { findEventByTitle, eventEditCommand } from './utils/events.js';
import { pickInstalledWidgets } from './utils/installModules.js';
import { buildModuleContext } from './utils/wenContext.js';
import { getLanguage, setLanguage, t } from './i18n/index.js';
import {
  pad, fmtTime, speakTime, norm, load, save, findApp,
  clockParts, eventInfo,
  speakText, onSpeechState, stopSpeech, taskLabel, notifyNow,
  scheduleNotice, clearNotice, runDueNotices,
  startMicLevel, stopMicLevel
} from './utils/helpers.js';
import { useSystemStats } from './hooks/useSystemStats.js';
import { useMedia } from './hooks/useMedia.js';
import { useCalendar } from './hooks/useCalendar.js';
import { useWeather, fetchWeatherFor, describeWeather } from './hooks/useWeather.js';
import { useGithub } from './hooks/useGithub.js';
import { useAiLimits } from './hooks/useAiLimits.js';
import { useProactive } from './hooks/useProactive.js';
import { useProfiles } from './hooks/useProfiles.js';
import { useAssistantMemory } from './hooks/useAssistantMemory.js';
import { useUpdater } from './hooks/useUpdater.js';

import ChatPanel from './components/panels/ChatPanel.jsx';
import MusicaPanel from './components/panels/MusicaPanel.jsx';
import TareasPanel from './components/panels/TareasPanel.jsx';
import SistemaPanel from './components/panels/SistemaPanel.jsx';
import AgendaPanel from './components/panels/AgendaPanel.jsx';
import NotasPanel from './components/panels/NotasPanel.jsx';
import CalendarioPanel from './components/panels/CalendarioPanel.jsx';
import BuscadorPanel from './components/panels/BuscadorPanel.jsx';
import ClimaPanel from './components/panels/ClimaPanel.jsx';
import PomodoroPanel from './components/panels/PomodoroPanel.jsx';
import GithubPanel from './components/panels/GithubPanel.jsx';
import LimitesPanel from './components/panels/LimitesPanel.jsx';
import AjustesForm from './components/panels/AjustesForm.jsx';
import WenAvatar, { WEN_STATES } from './components/WenAvatar.jsx';

// ─── Helpers ───────────────────────────────────────────────────────────────────

const VOICE_MAX_MS = 15000;
const VOICE_PERMISSION_MS = 20000;
const WELCOME = {
  es: { role: 'bot', text: 'Hola, soy Wen, tu asistente. Puedo resumir tu día, agendar eventos, añadir tareas o controlar tu música.' },
  en: { role: 'bot', text: "Hi, I'm Wen, your assistant. I can summarize your day, schedule events, add tasks or control your music." }
};
const welcomeFor = lang => WELCOME[lang] || WELCOME.es;
// Los saludos contextuales no se acumulan entre sesiones.
const GREETING_RE = /^(Buenos días|Buenas tardes|Buenas noches|Good morning|Good afternoon|Good evening)[\s,]/i;
const withoutGreetings = list => (Array.isArray(list) ? list : []).filter(
  m => m && !(m.role === 'bot' && (m.greeting || GREETING_RE.test(m.text || '')))
);
const CHAT_MAX = 80;

// ─── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  // ── Prefs ──
  const [edge, setEdge]     = useState(() => load('edge', 'top'));
  const [theme, setTheme]   = useState(() => {
    const saved = load('theme', 'dark');
    return ['dark', 'light', 'system'].includes(saved) ? saved : 'dark';
  });
  const [systemLight, setSystemLight] = useState(() =>
    typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
  );
  const [lang, setLang]     = useState(() => getLanguage());
  const [hoverTip, setHoverTip] = useState('');
  const [size, setSize]     = useState(() => load('size', 'm'));
  const [alwaysOnTop, setAlwaysOnTop] = useState(() => load('alwaysOnTop', false));
  const [autoHide, setAutoHide]       = useState(() => load('autoHide', false));
  const [meetingMode, setMeetingMode] = useState(() => load('meetingMode', false));
  const [systemAlerts, setSystemAlerts] = useState(() => load('systemAlerts', true));
  const [quiet, setQuiet] = useState(() => {
    const q = load('quietHours', {});
    const time = (value, fallback) => /^\d{1,2}:\d{2}$/.test(String(value || '')) ? value : fallback;
    return { enabled: !!q?.enabled, start: time(q?.start, '22:00'), end: time(q?.end, '08:00') };
  });
  const [autostart, setAutostart] = useState(false);
  const [monitorIndex, setMonitorIndex] = useState(() => load('monitorIndex', -1));
  const [monitors, setMonitors] = useState([]);

  // ── Widgets ──
  const [widgets, setWidgets] = useState(() =>
    load('widgets', DEFAULT_WIDGETS).filter(id => id !== 'ajustes'));
  // Hasta comprobar la selección del instalador no se guarda nada: guardar
  // widgets=[] al montar hacía creer que ya había módulos guardados y la
  // selección del instalador se descartaba (la barra arrancaba vacía).
  const [installChecked, setInstallChecked] = useState(false);

  // ── UI state ──
  const [panel, setPanel]     = useState(null);
  const [picker, setPicker]   = useState(false);
  const [settings, setSettings] = useState(false);
  const [dragId, setDragId]   = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [compact, setCompact] = useState(() => {
    const saved = load('compact_widgets', []);
    return Array.isArray(saved) ? saved : [];
  });
  const [toast, setToast]     = useState('');
  const [now, setNow]         = useState(new Date());
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  // Estado visual de la burbuja: una sola fuente para el dibujo y para lectores de pantalla.
  const [wenState, setWenState] = useState('reposo');
  // La burbuja no se monta ni desmonta al cambiar de estado: solo cambia su cara,
  // para que no parpadee cuando pasa de hablar a escuchar o viceversa.
  const [bubbleVisible, setBubbleVisible] = useState(false);
  // Frase corta que Wen dice dentro de su burbuja cuando algo falla (paso 5 del doc).
  const [wenFrase, setWenFrase] = useState('');
  const voiceCaptureRef = useRef(null);
  const [voiceCapture, setVoiceCapture] = useState(null);
  const voiceInterruptToken = useRef(0);
  // Ciclo de la burbuja con tiempos mínimos: «pensando» no se va antes de 600 ms
  // y cada estado sabe cuánto lleva activo, para evitar parpadeos.
  const wenStateRef = useRef('reposo');
  const wenDesdeRef = useRef(Date.now());
  const wenTimerRef = useRef(0);
  const setWenMin = next => {
    const actual = wenStateRef.current;
    if (actual === next) return;
    const MIN = { escuchando: 0, pensando: 600, hablando: 0, error: 0, reposo: 0 };
    const espera = Math.max(0, (MIN[actual] || 0) - (Date.now() - wenDesdeRef.current));
    clearTimeout(wenTimerRef.current);
    const aplicar = () => {
      clearTimeout(wenTimerRef.current);
      wenDesdeRef.current = Date.now();
      wenStateRef.current = next;
      setWenState(next);
    };
    if (espera === 0) aplicar();
    else wenTimerRef.current = setTimeout(aplicar, espera);
  };
  useEffect(() => {
    wenStateRef.current = wenState;
    wenDesdeRef.current = Date.now();
  }, [wenState]);

  // Barge-in: corta el ciclo de voz al instante. Esc vuelve a reposo; el botón
  // del micrófono interrumpe y pasa directo a escuchar (ver toggleVoice).
  const cancelarCicloVoz = () => {
    ++voiceInterruptToken.current; // los resultados viejos ya no aplican
    const capture = voiceCaptureRef.current;
    voiceCaptureRef.current = null;
    setVoiceCapture(null);
    if (capture?.stop) { try { capture.stop(); } catch {} }
    stopMicLevel();
    stopSpeech(); // si estaba hablando, se calla aquí mismo
    setListening(false);
    setWenFrase('');
    setWenMin('reposo');
  };

  // ── Data ──
  const [chat, setChat]   = useState(() => {
    // Se descarta una sola vez el historial de pruebas antiguas para que Wen
    // no responda a preguntas que el usuario no hizo en esta sesión.
    if (!load('chat_reset_2026_12_09', false)) {
      save('chat_reset_2026_12_09', true);
      return [welcomeFor(getLanguage())];
    }
    return withoutGreetings(load('chat', [welcomeFor(getLanguage())])).slice(-16);
  });
  const [tasks, setTasks] = useState(() => {
    try {
      // No se borran tareas antiguas: la migración solo marca la versión.
      if (!localStorage.getItem('tasks_v1')) { localStorage.setItem('tasks_v1', '1'); }
    } catch {}
    const saved = load('tasks', []);
    return Array.isArray(saved) ? saved : [];
  });
  const [notes, setNotes] = useState(() => load('notes', ''));
  const [aiConfig, setAiConfig] = useState({ api_key: '', base_url: '', model: '', stt_model: '', stt_base_url: '', stt_api_key: '', language: '', tts_voice: 'es-ES-XimenaNeural', tts_rate: '-8%', tts_pitch: '+0Hz' });
  // Los servidores locales no piden clave: lo imprescindible es la URL y un modelo elegido.
  const aiReady = !!(String(aiConfig.base_url || '').trim() && String(aiConfig.model || '').trim());
  const [aiModels, setAiModels] = useState([]);
  const [voiceModels, setVoiceModels] = useState([]);
  const [aiModelsError, setAiModelsError] = useState('');
  const [appsList, setAppsList] = useState([]);
  const [pomo, setPomo] = useState(() => load('pomodoro', { mode: 'focus', remaining: 25 * 60, running: false, endsAt: null }));
  const [systemHot, setSystemHot] = useState(false);
  const [fullscreenApp, setFullscreenApp] = useState(false);

  // ── Custom hooks ──
  const showToast = useCallback(msg => { setToast(msg); setTimeout(() => setToast(''), 2200); }, []);
  const tr = useCallback((es, en) => (getLanguage() === 'en' ? en : es), []);
  const stats = useSystemStats(3000, widgets.includes('sistema'));
  const { media, controlMedia } = useMedia(
    msg => showToast(tr('Error multimedia: ', 'Media error: ') + msg),
    3000,
    widgets.includes('musica')
  );
  const { calConfig, setCalConfig, upcomingEvents, nextEvent, addLocalEvent, deleteLocalEvent, updateLocalEvent } = useCalendar(now, lang, widgets.includes('agenda') || widgets.includes('calendario'));
  const { city: weatherCity, setCity: setWeatherCity, weather } = useWeather(widgets.includes('clima'));
  const { user: githubUser, setUser: setGithubUser, events: ghEvents, recent: ghRecent, error: ghError, label: ghLabel } = useGithub(lang, widgets.includes('github'));
  const { limits: aiLimits, error: limitsError } = useAiLimits(widgets.includes('limites'));
  const updater = useUpdater();
  const updateNoticed = useRef('');
  useEffect(() => {
    if (updater.status !== 'available' || !updater.version) return;
    if (updateNoticed.current === updater.version) return;
    updateNoticed.current = updater.version;
    showToast(tr(`Barra ${updater.version} disponible: pulsa la flecha para actualizar`, `Barra ${updater.version} available: click the arrow to update`));
  }, [updater.status, updater.version, showToast, tr]);
  const { queued, releaseQueued } = useProactive({ now, tasks, events: upcomingEvents, aiLimits, weather, quiet, lang });
  // El panel Eventos lista solo eventos (y la cuota IA): las tareas con
  // fecha viven en Tareas. Mezclarlas aqui las duplicaba y contradecia el
  // aviso «No hay próximos eventos».
  const agendaItems = useMemo(
    () => buildAgendaItems({ now, events: upcomingEvents, aiLimits, lang }),
    [now, upcomingEvents, aiLimits, lang]
  );
  const { profiles, saveProfile, applyProfile, resetProfile } = useProfiles(widgets, setWidgets, lang);
  const { memory, setName, remember, greeting } = useAssistantMemory(lang);

  // ── Refs ──
  const winRef      = useRef(null);
  const recorderRef = useRef(null);
  const srRef = useRef(null);
  const voiceRef = useRef(null);
  const voiceTokenRef = useRef(0);
  const speechTokenRef = useRef(0);
  const speakingSinceRef = useRef(0);
  const speakingTimerRef = useRef(null);
  const speakRef    = useRef(false);
  const meetingKeyRef = useRef(null);
  const hotCountRef = useRef(0);
  const alertedRef  = useRef(false);
  const hiddenRef   = useRef(false);
  const fsOnRef     = useRef(0);
  const fsOffRef    = useRef(0);
  const dialogRef   = useRef(null);
  const lastFocusRef = useRef(null);
  const dataHydratedRef = useRef(false);

  // ── Init ──
  useEffect(() => {
    invoke('load_ai_config').then(cfg => {
      if (!cfg) return;
      setAiConfig(cfg);
      if (String(cfg.base_url || '').trim()) {
        loadAiModels(cfg.api_key, cfg.base_url, cfg.model);
      }
      if (String(cfg.stt_base_url || '').trim() || String(cfg.stt_api_key || '').trim()) {
        loadVoiceModels(cfg.stt_api_key, cfg.stt_base_url);
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { invoke('is_autostart_enabled').then(setAutostart).catch(() => {}); }, []);
  useEffect(() => { invoke('list_monitors').then(setMonitors).catch(() => setMonitors([])); }, []);
  useEffect(() => {
    let untray, unshortcut;
    listen('tray-settings', () => { setPanel(null); setSettings(true); }).then(fn => { untray = fn; }).catch(() => {});
    listen('global-shortcut', event => {
      const action = event?.payload;
      if (action === 'voz') { voiceRef.current?.(); return; }
      if (action === 'asistente' || action === 'buscador' || action === 'pomodoro') {
        setSettings(false);
        setPanel(prev => prev === action ? null : action);
      }
    }).then(fn => { unshortcut = fn; }).catch(() => {});
    return () => { if (untray) untray(); if (unshortcut) unshortcut(); };
  }, []);
  useEffect(() => { invoke('list_apps').then(setAppsList).catch(() => setAppsList([])); }, []);
  useEffect(() => {
    invoke('get_installed_modules').then(ids => {
      const valid = pickInstalledWidgets(ids, Object.keys(MODULES), {
        hasSavedWidgets: localStorage.getItem('widgets') !== null,
        done: load('install_selection_done', false),
      });
      if (valid) {
        setWidgets(valid);
        save('install_selection_done', true);
      }
    }).catch(() => {}).finally(() => setInstallChecked(true));
  }, []);
  useEffect(() => { (async () => { try { if (!(await isPermissionGranted())) await requestPermission(); } catch {} })(); }, []);
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(h); }, []);
  useEffect(() => {
    if (!window.matchMedia) return;
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = e => setSystemLight(e.matches);
    if (query.addEventListener) query.addEventListener('change', onChange);
    else query.addListener(onChange);
    return () => {
      if (query.removeEventListener) query.removeEventListener('change', onChange);
      else query.removeListener(onChange);
    };
  }, []);
  useEffect(() => {
    const clear = () => { clearTimeout(speakingTimerRef.current); speakingTimerRef.current = null; };
    const off = onSpeechState(on => {
      clear();
      if (on) {
        const actual = wenStateRef.current;
        if (actual === 'escuchando') {
          // Respuesta vieja que llega tarde tras un barge-in: no interrumpe
          // la escucha nueva ni enciende el modo hablando.
          stopSpeech();
          return;
        }
        speakingSinceRef.current = Date.now();
        setSpeaking(true);
        // Si su voz suena, Wen está hablando, venga de pensando o de un
        // reposo al que un temporizador la hubiera mandado antes de tiempo.
        setWenMin('hablando');
        // Seguridad lejana por si el fin del audio nunca llega: dos
        // minutos, nunca a mitad de una respuesta normal.
        speakingTimerRef.current = setTimeout(() => {
          setSpeaking(false);
          if (wenStateRef.current === 'hablando') setWenMin('reposo');
        }, 120000);
        return;
      }
      const restante = Math.max(800, 4000 - (Date.now() - speakingSinceRef.current));
      speakingTimerRef.current = setTimeout(() => {
        setSpeaking(false);
        // La burbuja se cierra cuando Wen termina de hablar su respuesta.
        if (wenStateRef.current === 'hablando') setWenMin('reposo');
      }, restante);
    });
    return () => { off(); clear(); };
  }, []);
  // ── Persist ──
  useEffect(() => {
    if (!installChecked) return;
    setLanguage(lang);
    save('edge', edge); save('theme', theme); save('size', size);
    save('widgets', widgets); save('chat', chat.filter(m => !m.greeting)); save('tasks', tasks); save('notes', notes);
    save('compact_widgets', compact);
    save('alwaysOnTop', alwaysOnTop); save('autoHide', autoHide); save('monitorIndex', monitorIndex);
    save('meetingMode', meetingMode); save('systemAlerts', systemAlerts); save('quietHours', quiet); save('pomodoro', pomo);
  }, [edge, theme, size, lang, widgets, chat, tasks, notes, alwaysOnTop, autoHide, meetingMode, systemAlerts, quiet, pomo, monitorIndex, compact, installChecked]);

  // ── Datos compartidos con Wen (fuente única en Rust) ──
  // Al arrancar se mezcla una sola vez lo que hubiera en localStorage con los
  // datos del agente. Después manda el backend y localStorage queda de caché.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await invoke('migrate_agent_data', {
          tasks,
          events: load('local_events', []),
          notes
        });
        if (!alive) return;
        if (Array.isArray(d?.tasks)) setTasks(d.tasks);
        if (typeof d?.notes === 'string') setNotes(d.notes);
        window.dispatchEvent(new CustomEvent('barra-events-replace', { detail: d?.events || [] }));
      } catch {
        if (alive) {
          window.dispatchEvent(new CustomEvent('barra-events-replace', { detail: load('local_events', []) }));
        }
      }
      if (alive) dataHydratedRef.current = true;
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!dataHydratedRef.current) return;
    const id = setTimeout(() => { invoke('save_tasks', { tasks }).catch(() => {}); }, 350);
    return () => clearTimeout(id);
  }, [tasks]);

  useEffect(() => {
    if (!dataHydratedRef.current) return;
    const id = setTimeout(() => { invoke('save_notes', { notes }).catch(() => {}); }, 350);
    return () => clearTimeout(id);
  }, [notes]);

  const refreshAgentData = useCallback(async () => {
    try {
      const d = await invoke('load_agent_data');
      if (Array.isArray(d?.tasks)) setTasks(d.tasks);
      if (typeof d?.notes === 'string') setNotes(d.notes);
      window.dispatchEvent(new CustomEvent('barra-events-replace', { detail: d?.events || [] }));
    } catch {}
  }, []);

  // El saludo inicial del chat sigue al idioma aunque estuviera ya guardado.
  useEffect(() => {
    setChat(c => {
      if (!c.length) return [welcomeFor(lang)];
      const known = Object.values(WELCOME).some(w => w.text === c[0].text);
      const want = welcomeFor(lang);
      return known && c[0].text !== want.text ? [want, ...c.slice(1)] : c;
    });
  }, [lang]);

  // El historial no crece sin límite: se conservan los últimos mensajes.
  useEffect(() => {
    if (chat.length > CHAT_MAX) setChat(c => c.slice(-CHAT_MAX));
  }, [chat.length]);

  // ── Task notifications ──
  useEffect(() => {
    tasks.forEach(t => {
      if (!t.due) return;
      const key = 't:' + t.t + ':' + t.due;
      if (t.done) {
        clearNotice(key);
        return;
      }
      scheduleNotice(key, t.due, tr('Tarea en 1 hora', 'Task in 1 hour'), t.t);
    });
  }, [tasks, tr]);

  // Los avisos programados se disparan desde aquí (el plugin no programa en escritorio).
  useEffect(() => {
    runDueNotices();
    const h = setInterval(runDueNotices, 30 * 1000);
    return () => clearInterval(h);
  }, []);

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
        pomo.mode === 'focus' ? tr('Descanso', 'Break') : tr('Fin del descanso', 'Break over'),
        pomo.mode === 'focus'
          ? tr('25 minutos de enfoque completados. Descansa 5 minutos.', '25 minutes of focus completed. Take a 5 minute break.')
          : tr('Descanso terminado. A por otro Pomodoro.', 'Break finished. On to the next Pomodoro.')
      );
      showToast(pomo.mode === 'focus' ? tr('¡Descanso de 5 minutos!', '5 minute break!') : tr('Descanso terminado', 'Break finished'));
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
    notifyNow(tr('Modo Reunión', 'Meeting mode'), tr('Música pausada: ', 'Music paused: ') + nextEvent.title + tr(' empieza en 5 minutos', ' starts in 5 minutes'));
    showToast(tr('Modo Reunión: música pausada', 'Meeting mode: music paused'));
  }, [meetingMode, nextEvent, media, now, controlMedia, showToast]);

  // ── Detectar app a pantalla completa ──
  useEffect(() => {
    const check = () => invoke('is_fullscreen_on_monitor', { index: monitorIndex >= 0 ? monitorIndex : 0 }).then(active => {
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
  }, [monitorIndex]);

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
      notifyNow(tr('Sistema al límite', 'System at limit'), 'CPU ' + Math.round(cpu) + '% · GPU ' + Math.round(gpu) + '% ' + tr('sostenidos', 'sustained'));
      showToast(tr('Sistema al límite: CPU/GPU > 90%', 'System at limit: CPU/GPU > 90%'));
    } else if (!hot && hotCountRef.current === 0 && alertedRef.current) {
      alertedRef.current = false;
      setSystemHot(false);
    }
  }, [stats, systemAlerts, showToast]);

  // El idioma del documento acompaña a la interfaz (lectores de pantalla y estilos nativos).
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  // ── Window init & resize on panel/modal/edge change ──
  // El rectángulo del monitor se cachea: pedirlo en cada reajuste
  // retrasaba el encogido al cerrar un panel y se veía en dos tiempos.
  const monitorCacheRef = useRef(null);
  const getWindowDims = async () => {
    try {
      let mon = monitorCacheRef.current;
      if (!mon || mon.monitorIndex !== monitorIndex) {
        const m = await invoke('get_monitor_rect', { index: monitorIndex >= 0 ? monitorIndex : null });
        const scale = (await getCurrentWindow().scaleFactor().catch(() => 1)) || 1;
        mon = {
          monitorIndex,
          screenW: Math.round(m.width / scale),
          screenH: Math.round(m.height / scale),
          monitorX: Math.round(m.x / scale),
          monitorY: Math.round(m.y / scale),
        };
        monitorCacheRef.current = mon;
      }
      const { screenW, screenH, monitorX, monitorY } = mon;
      // Ancho justo para el contenido visible: así la ventana no tapa los iconos del escritorio.
      let content = 0;
      document.querySelectorAll('.dock, .panel, .modal').forEach(el => {
        const w = el.classList.contains('dock') ? el.scrollWidth : el.getBoundingClientRect().width;
        if (w) content = Math.max(content, w);
      });
      // El selector de módulos necesita su ancho completo (580 + márgenes).
      const width = Math.min(Math.round(screenW - 20), Math.max(picker ? 640 : 560, Math.ceil(content) + 40));
      const x = monitorX + Math.round((screenW - width) / 2);
      return { width, x, y: monitorY, screenH: monitorY + screenH, bottom: monitorY + screenH };
    } catch {
      const width = 800;
      return { width, x: Math.max(0, Math.round(((window.screen?.width || 1600) - width) / 2)), y: 0, screenH: 900, bottom: 900 };
    }
  };

  // Aplica tamaño y posición solo si cambian, y descarta resultados viejos.
  const lastLayoutRef = useRef(null);
  const layoutGenRef = useRef(0);
  const layoutWindow = useCallback(async () => {
    if (!winRef.current) {
      try { winRef.current = getCurrentWindow(); } catch { return; }
    }
    const w = winRef.current;
    const gen = ++layoutGenRef.current;
    try {
      const { width, x, y: monitorY, bottom } = await getWindowDims();
      if (gen !== layoutGenRef.current) return;
      // La burbuja de Wen vive fuera del dock: la ventana debe crecer mientras exista,
      // si no, el sistema la recorta y solo se ve una franja del avatar.
      const burbuja = speaking || bubbleVisible || wenState !== 'reposo';
      const height = panel ? 576 : picker ? 720 : settings ? 620 : hoverTip ? 150 : burbuja ? 470 : 96;
      const y = edge === 'bottom' ? Math.round(bottom - height) : monitorY;
      const last = lastLayoutRef.current;
      if (last && last.width === width && last.height === height && last.x === x && last.y === y) return;
      lastLayoutRef.current = { width, height, x, y };
      // Al cerrar un panel/modal la ventana se encoge animada a la vez
      // que el panel sale: en instantáneo se veía en dos cuotas.
      if (last && last.height >= 500 && height <= 470) {
        const desde = last.height;
        const inicio = performance.now();
        const paso = async () => {
          if (gen !== layoutGenRef.current) return;
          const t = Math.min(1, (performance.now() - inicio) / 180);
          const e = 1 - Math.pow(1 - t, 3);
          const h = Math.round(desde + (height - desde) * e);
          const yy = edge === 'bottom' ? Math.round(bottom - h) : monitorY;
          try {
            await w.setSize(new LogicalSize(width, h));
            await w.setPosition(new LogicalPosition(x, yy));
          } catch {}
          if (t < 1) requestAnimationFrame(paso);
        };
        requestAnimationFrame(paso);
        return;
      }
      await w.setSize(new LogicalSize(width, height));
      await w.setPosition(new LogicalPosition(x, y));
    } catch (e) {
      if (panel || picker || settings) showToast(tr('No se pudo abrir: ', 'Could not open: ') + localizeError(e?.message || e, lang));
    }
  }, [panel, picker, settings, hoverTip, speaking, bubbleVisible, wenState, edge, monitorIndex, lang]);

  useEffect(() => { layoutWindow(); }, [layoutWindow, widgets]);

  // El dock crece con el contenido (títulos, widgets, fuentes): reajusta la ventana para no recortarlo.
  useEffect(() => {
    const dock = document.querySelector('.dock');
    if (!dock) return;
    let timer = 0;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { layoutWindow(); }, 250);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(dock, { childList: true, subtree: true, characterData: true });
    document.fonts?.ready.then(schedule).catch(() => {});
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [layoutWindow]);

  // ── Controles rápidos exclusivos: normaliza estados antiguos con ambos activos ──
  // Se conserva la opción más restrictiva (auto-ocultar y horas de silencio).
  useEffect(() => {
    if (alwaysOnTop && autoHide) setAlwaysOnTop(false);
    if (systemAlerts && quiet.enabled) setSystemAlerts(false);
    // Solo al arrancar; después la exclusividad la aplican los controles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      const { width, x, y: monitorY, bottom } = await getWindowDims();
      const alto = wenStateRef.current !== 'reposo' ? 190 : 96; // la burbuja necesita la ventana alta
      const y = edge === 'bottom' ? Math.round(bottom - alto) : monitorY;
      await winRef.current.setSize(new LogicalSize(width, alto));
      await winRef.current.setPosition(new LogicalPosition(x, y));
      hiddenRef.current = false;
    } catch {}
  }, [edge, monitorIndex]);

  useEffect(() => {
    if (!autoHide) return;
    const dock = document.querySelector('.dock');
    if (!dock) return;
    const onLeave = () => {
      if (panel || picker || settings || speaking || wenStateRef.current !== 'reposo') return;
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(async () => {
        try {
          if (!winRef.current) return;
          const { width, x, y: monitorY, bottom } = await getWindowDims();
          const y = edge === 'bottom' ? Math.round(bottom - 2) : monitorY;
          await winRef.current.setSize(new LogicalSize(width, 2));
          await winRef.current.setPosition(new LogicalPosition(x, y));
          hiddenRef.current = true;
        } catch {}
      }, 600);
    };
    dock.addEventListener('mouseleave', onLeave);
    dock.addEventListener('mouseenter', showBar);
    return () => {
      dock.removeEventListener('mouseleave', onLeave);
      dock.removeEventListener('mouseenter', showBar);
      clearTimeout(hideTimerRef.current);
    };
  }, [autoHide, edge, panel, picker, settings, speaking, showBar]);

  // ── Clics a través de la barra: la ventana solo captura el ratón sobre la interfaz ──
  // Sin esto, el área transparente de la ventana tapa los iconos del escritorio.
  useEffect(() => {
    let alive = true;
    let lastIgnore = null;
    const tick = async () => {
      const w = winRef.current;
      if (!w) return;
      let overUi = true; // ante cualquier duda, mantener el comportamiento actual
      try {
        const pos = await w.outerPosition();
        const scale = await w.scaleFactor();
        const [cx, cy] = await invoke('get_cursor_position');
        const el = document.elementFromPoint((cx - pos.x) / scale, (cy - pos.y) / scale);
        // Con un panel o modal abierto se captura todo para poder cerrarlo al hacer clic fuera.
        overUi = !!document.querySelector('.panel, .overlay')
          || !!(el && el.closest('.dock, .panel, .overlay'));
      } catch {}
      if (!alive) return;
      if (overUi) clearTimeout(hideTimerRef.current);
      const ignore = !overUi;
      if (ignore === lastIgnore) return;
      lastIgnore = ignore;
      try { await w.setIgnoreCursorEvents(ignore); } catch {}
    };
    tick();
    const h = setInterval(tick, 150);
    return () => { alive = false; clearInterval(h); };
  }, []);

  // ── Rechazar arrastres externos de archivos ──
  // Barra no los usa y un drop accidental podría navegar el webview fuera de la app.
  // Se filtra por tipo "Files" para no romper el arrastre interno de módulos.
  useEffect(() => {
    const external = e => Array.from(e.dataTransfer?.types || []).includes('Files');
    const onOver = e => {
      if (!external(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'none';
    };
    const onDrop = e => { if (external(e)) e.preventDefault(); };
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // Con la barra oculta, detectar el cursor cerca del borde de la pantalla
  useEffect(() => {
    if (!autoHide) {
      if (hiddenRef.current) showBar();
      return;
    }
    const h = setInterval(async () => {
      if (fullscreenApp || !hiddenRef.current) return;
      try {
        const [cursorX, y] = await invoke('get_cursor_position');
        const m = await invoke('get_monitor_rect', { index: monitorIndex >= 0 ? monitorIndex : null });
        const inMonitor = cursorX >= m.x && cursorX <= m.x + m.width;
        const near = inMonitor && (edge === 'top' ? y <= m.y + 12 : y >= m.y + m.height - 12);
        if (near) await showBar();
      } catch {}
    }, 150);
    return () => clearInterval(h);
  }, [autoHide, edge, showBar, fullscreenApp]);

  // ── Saludo contextual al abrir el Asistente (una vez por sesión) ──
  const greetedRef = useRef(false);
  useEffect(() => {
    if (panel !== 'asistente' || greetedRef.current) return;
    greetedRef.current = true;
    const text = greeting(nextEvent, tasks);
    setChat(prev => [...withoutGreetings(prev), { role: 'bot', text, greeting: true }]);
  }, [panel, greeting, nextEvent, tasks]);

  // ── Close panel on outside click (nunca mientras hay un modal abierto) ──
  // En captura: el manejador de React puede desmontar el botón pulsado
  // (elegir un día cierra el calendario; borrar desmonta su fila) antes de
  // que un listener en burbuja vea el clic, y al no tener ya ancestros se
  // tomaba por un clic fuera y cerraba el panel. En captura el objetivo
  // aún está en el árbol y se reconoce como clic interior.
  useEffect(() => {
    const h = e => {
      if (!panel || settings || picker) return;
      if (e.target.closest('.panel') || e.target.closest('.dock') || e.target.closest('.overlay')) return;
      setPanel(null);
    };
    document.addEventListener('click', h, true);
    return () => document.removeEventListener('click', h, true);
  }, [panel, settings, picker]);

  // ── Atajos: Ctrl+1…9 abre el módulo N, Ctrl+0/Esc cierra, Ctrl+←/→ mueve ──
  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        window.location.reload();
        return;
      }
      const el = e.target;
      if (e.key === 'Escape') {
        if (settings) setSettings(false);
        else if (picker) setPicker(false);
        else if (panel) setPanel(null);
        else if (wenStateRef.current !== 'reposo') {
          // Barge-in con Esc: Wen se calla al instante y la burbuja se cierra.
          e.preventDefault();
          cancelarCicloVoz();
        }
        return;
      }
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (typing) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const tile = el?.closest?.('[data-widget]');
        const id = tile?.dataset.widget;
        const i = id ? widgets.indexOf(id) : -1;
        const j = i + (e.key === 'ArrowLeft' ? -1 : 1);
        if (i < 0 || j < 0 || j >= widgets.length) return;
        e.preventDefault();
        setWidgets(ws => { const next = [...ws]; [next[i], next[j]] = [next[j], next[i]]; return next; });
        showToast(tr('Módulo movido a la posición ', 'Module moved to position ') + (j + 1));
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        setPanel(null);
        return;
      }
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > 9) return;
      const id = widgets[n - 1];
      if (!id || !MODULES[id]) return;
      e.preventDefault();
      setSettings(false);
      setPicker(false);
      setPanel(prev => (prev === id ? null : id));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [widgets, panel, picker, settings, showToast, tr]);

  // ── Foco: entra en el diálogo al abrir y vuelve al disparador al cerrar ──
  useEffect(() => {
    const open = Boolean(panel || picker || settings);
    if (open) {
      if (!lastFocusRef.current) lastFocusRef.current = document.activeElement;
      const t = setTimeout(() => {
        const d = dialogRef.current;
        if (!d) return;
        const first = d.querySelector('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href]');
        first?.focus();
      }, 0);
      return () => clearTimeout(t);
    }
    const prev = lastFocusRef.current;
    lastFocusRef.current = null;
    if (prev && document.contains(prev)) prev.focus();
  }, [panel, picker, settings]);

  // ── Trampa de foco en diálogos modales ──
  useEffect(() => {
    if (!picker && !settings) return;
    const onTrap = e => {
      if (e.key !== 'Tab') return;
      const d = dialogRef.current;
      if (!d) return;
      const items = Array.from(d.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'))
        .filter(el => el.getBoundingClientRect().width > 0);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!d.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onTrap, true);
    return () => document.removeEventListener('keydown', onTrap, true);
  }, [picker, settings]);

  // ── Drag ──
  const startDrag = e => {
    if (e.target.closest('button, input, textarea')) return;
    try { winRef.current?.startDragging(); } catch {}
  };
  const moveWidget = (from, to, after = false) => {
    if (!from || !to || from === to) return;
    setWidgets(ws => {
      const next = ws.filter(x => x !== from);
      let i = next.indexOf(to);
      if (i < 0) return ws;
      if (after) i += 1;
      next.splice(i, 0, from);
      return next;
    });
  };
  const toggleCompact = id => setCompact(cs => (cs.includes(id) ? cs.filter(x => x !== id) : [...cs, id]));

  // ── Save config ──
  const saveCal = async () => {
    if (!calConfig.ics_url.trim()) {
      showToast(tr('La URL iCal está vacía; no se ha sobrescrito nada', 'The iCal URL is empty; nothing was overwritten'));
      return;
    }
    try {
      await invoke('save_calendar_ics_url', { url: calConfig.ics_url.trim() });
      showToast(tr('URL iCal guardada', 'iCal URL saved'));
    } catch (e) { showToast(tr('Error: ', 'Error: ') + localizeError(e?.message || e, lang)); }
  };
  const loadAiModels = async (apiKey = aiConfig.api_key, baseUrl = aiConfig.base_url, currentModel = aiConfig.model) => {
    if (!String(baseUrl || '').trim()) {
      setAiModels([]);
      setAiModelsError('');
      return [];
    }
    try {
      const models = await invoke('list_ai_models', { apiKey, baseUrl });
      setAiModels(models || []);
      setAiModelsError(models?.length ? '' : tr('La API devolvió 0 modelos', 'The API returned 0 models'));
      // Un modelo guardado que tu API ya no ofrece no se queda como si fuera válido.
      if (currentModel && (models || []).length && !models.includes(currentModel)) {
        // El modelo escrito a mano puede ser válido aunque la API no lo liste.
        // Se mantiene guardado para no desconectar la asistente al guardar.
        showToast(tr(`El modelo ${currentModel} no aparece en la lista de tu API; se conserva igual`,
          `The model ${currentModel} is not listed by your API; keeping it anyway`));
      }
      return models || [];
    } catch (e) {
      setAiModels([]);
      setAiModelsError(e?.message || String(e));
      return [];
    }
  };
  const saveAi = async () => {
    try {
      const next = { ...aiConfig };
      await invoke('save_ai_config', { config: next });
      setAiConfig(next);
      const models = await loadAiModels(next.api_key, next.base_url, next.model);
      if (next.model && models.length && !models.includes(next.model)) {
        showToast(tr('Ese modelo no está en tu API: elige otro', 'That model is not offered by your API: choose another'));
      } else {
        showToast(tr('Configuración de IA guardada', 'AI settings saved'));
      }
    } catch (e) { showToast(tr('No se pudo guardar: ', 'Could not save: ') + localizeError(e?.message || e, lang)); }
  };

  // Carga los modelos en cuanto hay URL escrita, sin guardar nada.
  useEffect(() => {
    if (!settings) return;
    if (!String(aiConfig.base_url || '').trim()) {
      setAiModels([]);
      setAiModelsError('');
      return;
    }
    const h = setTimeout(() => { loadAiModels(); }, 900);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, aiConfig.api_key, aiConfig.base_url]);

  const loadVoiceModels = async (
    apiKey = String(aiConfig.stt_api_key || '').trim() || String(aiConfig.api_key || '').trim(),
    baseUrl = String(aiConfig.stt_base_url || '').trim() || String(aiConfig.base_url || '').trim()
  ) => {
    if (!String(baseUrl || '').trim()) { setVoiceModels([]); return; }
    try {
      setVoiceModels((await invoke('list_ai_models', { apiKey, baseUrl })) || []);
    } catch { setVoiceModels([]); }
  };

  // Los modelos de voz salen del proveedor de voz cuando tiene uno propio.
  useEffect(() => {
    if (!settings) return;
    if (!String(aiConfig.stt_base_url || '').trim() && !String(aiConfig.stt_api_key || '').trim()) {
      setVoiceModels([]);
      return;
    }
    const h = setTimeout(() => { loadVoiceModels(); }, 900);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, aiConfig.stt_base_url, aiConfig.stt_api_key]);

  const chatModels = useMemo(() => {
    const filtered = chatModelsOnly(aiModels);
    return filtered.length ? filtered : aiModels;
  }, [aiModels]);

  const sttModels = useMemo(() => {
    const hasVoiceProvider = Boolean(
      String(aiConfig.stt_base_url || '').trim() || String(aiConfig.stt_api_key || '').trim()
    );
    return voiceModelsOnly(hasVoiceProvider ? voiceModels : aiModels);
  }, [aiConfig.stt_base_url, aiConfig.stt_api_key, voiceModels, aiModels]);
  const [whisperModels, setWhisperModels] = useState([]);
  const [whisperModel, setWhisperModel] = useState(() => load('whisper_model', 'tiny'));
  const [downloadingModel, setDownloadingModel] = useState('');
  const loadWhisperModels = useCallback(() => {
    invoke('list_whisper_models').then(setWhisperModels).catch(() => setWhisperModels([]));
  }, []);
  useEffect(() => { loadWhisperModels(); }, [loadWhisperModels]);
  // Persist selected whisper model
  useEffect(() => { save('whisper_model', whisperModel); }, [whisperModel]);
  const downloadModel = async id => {
    setDownloadingModel(id);
    try {
      await invoke('download_whisper_model', { id });
      showToast(tr('Modelo local descargado', 'Local model downloaded'));
      setWhisperModel(id);
      save('whisper_model', id);
    } catch (e) {
      showToast(tr('No se pudo descargar: ', 'Could not download: ') + localizeError(e?.message || e, lang));
    } finally {
      setDownloadingModel('');
      loadWhisperModels();
    }
  };

  // ── Chat ──
  const handleAddLocalEvent = useCallback((title, startIso, kind = 'evento') => {
    const added = addLocalEvent(title, startIso, kind);
    showToast(added ? tr('Evento agendado: ', 'Event scheduled: ') + title : tr('Ese evento ya está en tu calendario', 'That event is already in your calendar'));
    return added;
  }, [addLocalEvent, showToast, tr]);

  const sendChat = useCallback(async (text, speak = false) => {
    const t = text.trim(); if (!t) return '';
    setChat(c => [...c, { role: 'user', text: t }, { role: 'bot', text: tr('Pensando…', 'Thinking…'), typing: true }]);
    // Mientras el modelo tarda, la espera se hace visible.
    const statusTimer = setTimeout(() => {
      setChat(c => c.map(m => m.typing
        ? { ...m, text: tr('Wen está pensando…', 'Wen is thinking…') }
        : m));
    }, 2500);
    let answer;
    try {
      const result = await invoke('wen_input', {
        text: t, lang, city: weatherCity || '',
        // Lo que el backend no ve (GitHub, Pomodoro, cuotas, iCal, clima):
        // sin esto Wen no tenía acceso a esos módulos y se lo inventaba.
        context: buildModuleContext({
          lang, githubUser, githubEvents: ghEvents, githubLabel: ghLabel,
          githubError: ghError, pomodoro: pomo, aiLimits,
          upcomingEvents, weather,
        }),
      });
      const actions = Array.isArray(result?.actions) ? result.actions : [];
      for (const act of actions) {
        if (act?.name === 'app_open') {
          const found = findApp(String(act.args?.name || ''), appsList);
          if (found) {
            try { await invoke('open_app', { path: found.path }); } catch {}
          }
        } else if (act?.name === 'url_open') {
          try { await invoke('open_url', { url: String(act.args?.url || '') }); } catch {}
        } else if (act?.name === 'media_control') {
          try { await invoke('media_control', { action: String(act.args?.action || '') }); } catch {}
        }
      }
      if (actions.some(act => /^(task_|event_|note_)/.test(act?.name || ''))) {
        await refreshAgentData();
      }
      answer = result.text || '';
    } catch (e) {
      answer = tr('No pude conectar con Wen. ', 'Could not reach Wen. ') + localizeError(e?.message || e, lang);
    }
    clearTimeout(statusTimer);
    if (!answer) answer = tr('No te entendí. Prueba a decirlo de otra forma.', 'I did not get that. Try saying it differently.');

    setChat(c => {
      const copy = [...c];
      const i = copy.findIndex(m => m.typing);
      if (i >= 0) copy.splice(i, 1, { role: 'bot', text: answer });
      else copy.push({ role: 'bot', text: answer });
      return copy;
    });

    if (speak) {
      const token = ++speechTokenRef.current;
      speakingSinceRef.current = Date.now();
      clearTimeout(speakingTimerRef.current);
      if (!panel && !picker && !settings) {
        try {
          const w = winRef.current || getCurrentWindow();
          const { width, x, y: monitorY, bottom } = await getWindowDims();
          const y = edge === 'bottom' ? Math.round(bottom - 190) : monitorY;
          await w.setSize(new LogicalSize(width, 190));
          await w.setPosition(new LogicalPosition(x, y));
        } catch {}
      }
      setSpeaking(true);
      setWenMin('hablando');
      const chars = answer.length;
      // Red de seguridad por si la síntesis se cuelga y nunca suena nada.
      // Es generosa a propósito: cerrar la burbuja lo manda el fin real del
      // audio (onSpeechState), no esta estimación, que con síntesis lenta
      // o respuestas largas la cerraba a mitad de frase.
      let fallback = setTimeout(() => {
        if (token === speechTokenRef.current) {
          setSpeaking(false);
          if (wenStateRef.current === 'hablando') setWenMin('reposo');
        }
      }, Math.min(120000, Math.max(30000, Math.round(chars / 8) * 1000 + 15000)));
      const spoken = /No pude conectar con Wen|Could not reach Wen/.test(answer)
        ? spokenApiError(answer, lang)
        : answer;
      const result = await speakText(spoken, lang);
      if (result === 'native' || result === 'browser' || result === 'sapi') {
        // Estas rutas avisan del fin real del audio: la estimación sobra.
        clearTimeout(fallback);
      } else if (result === 'external') {
        // El reproductor externo no avisa del fin: se estima desde que
        // empieza a sonar, con margen, y solo para esta ruta.
        clearTimeout(fallback);
        fallback = setTimeout(() => {
          if (token === speechTokenRef.current) {
            setSpeaking(false);
            if (wenStateRef.current === 'hablando') setWenMin('reposo');
          }
        }, Math.min(120000, Math.round(chars / 10) * 1000 + 4000));
      } else if (result === 'failed') {
        clearTimeout(fallback);
        if (token === speechTokenRef.current) {
          setSpeaking(false);
          if (wenStateRef.current === 'hablando') setWenMin('reposo');
        }
        showToast(tr('No pude hablar', 'Could not speak'));
      }
    }
    return answer;
  }, [lang, weatherCity, appsList, tr, getWindowDims, edge, panel, picker, settings, refreshAgentData, githubUser, ghEvents, ghLabel, ghError, pomo, aiLimits, upcomingEvents, weather]);

  const sendChatRef = useRef(sendChat);
  useEffect(() => { sendChatRef.current = sendChat; }, [sendChat]);
  const clearChat = useCallback(() => {
    setChat([welcomeFor(getLanguage())]);
    invoke('clear_wen_history').catch(() => {});
    showToast(tr('Conversación borrada', 'Conversation cleared'));
  }, [showToast]);

  // ── Voz: proveedor de la API si hay modelo de voz; en caso contrario Whisper local + navegador ──
  const handleTranscript = text => {
    if (!text?.trim()) return;
    sendChatRef.current(text, true);
  };

  const startWebSpeech = () => {
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) return false;
    try {
      const sr = new SR();
      sr.lang = aiConfig.language || (lang === 'en' ? 'en-US' : 'es-ES');
      sr.interimResults = false;
      sr.continuous = false;
      sr.onresult = ev => {
        setListening(false);
        const text = ev.results?.[0]?.[0]?.transcript || '';
        if (text.trim()) handleTranscript(text);
        else showToast(tr('No te he oído bien, prueba de nuevo', 'I could not hear clearly, please try again'));
      };
      sr.onerror = ev => {
        setListening(false);
        showToast(tr('No se pudo dictar: ', 'Could not dictate: ') + (ev.error || tr('desconocido', 'unknown')));
      };
      sr.onend = () => setListening(false);
      srRef.current = sr;
      setListening(true);
      sr.start();
      return true;
    } catch {
      setListening(false);
      return false;
    }
  };

  const testVoice = async () => {
    const sample = tr('Hola, soy Wen. Ya puedo escucharte y responderte.', "Hi, I'm Wen. I can listen and reply now.");
    const res = await speakText(sample, lang, {
      voice: aiConfig.tts_voice,
      rate: aiConfig.tts_rate,
      pitch: aiConfig.tts_pitch
    });
    if (res === 'failed') {
      showToast(tr('No pude hablar', 'Could not speak'));
    }
  };

  const toggleVoice = async () => {
    // Control manual: Alt+M empieza a grabar, Alt+M para y transcribe. Sin auto-stop por VAD.
    if (listening) {
      const miToken = ++voiceInterruptToken.current;
      const capture = voiceCaptureRef.current;
      voiceCaptureRef.current = null;
      setVoiceCapture(null);
      if (!capture?.stop) {
        setListening(false);
        setWenMin('reposo');
        return;
      }
      const audio = capture.stop();
      stopMicLevel();
      setListening(false);
      setWenMin('pensando');
      try {
          const sttLang = aiConfig.language || (lang === 'en' ? 'en' : 'es');
          const installedWhisper = whisperModels.find(m => m.id === whisperModel && m.installed)
            || whisperModels.find(m => m.installed)
            || null;
          const useApiStt = !installedWhisper && Boolean(aiConfig.stt_base_url && aiConfig.stt_model && aiConfig.stt_model !== 'local');
          let result = '';
          if (useApiStt) {
            result = await invoke('transcribe_audio', {
              audio: pcmToWavBase64(audio),
              model: aiConfig.stt_model,
              baseUrl: aiConfig.stt_base_url || aiConfig.base_url,
              apiKey: aiConfig.stt_api_key || aiConfig.api_key,
              language: sttLang
            });
          } else if (installedWhisper) {
            result = await invoke('transcribe_local', {
              pcmB64: pcmToBase64(audio),
              modelId: installedWhisper.id,
              lang: sttLang,
              keepLoaded: true
            });
          }
          // Si la interrumpieron mientras transcribía, este resultado ya no vale.
          if (miToken !== voiceInterruptToken.current) return;
          if (result?.trim()) handleTranscript(result);
          else {
            // La frase la dice Wen en su burbuja, no un toast del sistema.
            setWenFrase(tr('No te oí bien, ¿otra vez?', "I didn't catch that, once more?"));
            setWenMin('error');
          }
      } catch (e) {
        if (miToken !== voiceInterruptToken.current) return;
        setWenFrase(tr('No te oí bien, ¿otra vez?', "I didn't catch that, once more?"));
        setWenMin('error');
        showToast(tr('Error transcribiendo: ', 'Transcription error: ') + (e.message || e));
      }
      return;
    }

    // Barge-in con el micrófono: si Wen estaba hablando o pensando, se calla
    // al instante y pasa directa a escuchar.
    const estadoAntes = wenStateRef.current;
    if (estadoAntes === 'hablando' || estadoAntes === 'pensando') {
      ++voiceInterruptToken.current;
      stopSpeech();
      setWenFrase('');
    }

    // Local-first: priorizar Whisper local si hay modelo instalado y seleccionado
    const installedWhisper = whisperModels.find(m => m.id === whisperModel && m.installed)
      || whisperModels.find(m => m.installed)
      || null;
    const useApiStt = !installedWhisper && Boolean(aiConfig.stt_base_url && aiConfig.stt_model && aiConfig.stt_model !== 'local');
    if (!useApiStt && !installedWhisper) {
      if (startWebSpeech()) return;
      showToast(tr(
        'Descarga un modelo local (Whisper) o elige un modelo de voz de tu API en Ajustes',
        'Download a local Whisper model or choose an API voice model in Settings'
      ));
      return;
    }

    // STT local funciona sin LLM API; solo avisa si no hay LLM para responder
    if (!aiReady && !useApiStt) {
      showToast(tr('Voz local activa (respuestas requieren IA en Ajustes)', 'Local voice active (replies need AI in Settings)'));
    } else if (!aiReady) {
      showToast(tr('Configura tu API de IA primero', 'Configure your AI API first'));
      return;
    }

    invoke('wen_warmup').catch(() => {}); // qwen se carga mientras hablas
    setListening(true);
    setWenFrase(''); // ciclo nuevo: se olvida la frase del error anterior
    setWenMin('escuchando');

    try {
      const capture = await startPcmCapture();
      startMicLevel(capture.stream); // alimenta el aura de Wen con el nivel real del micro
      voiceCaptureRef.current = capture;
      setVoiceCapture(capture);
    } catch (e) {
      stopMicLevel();
      setListening(false);
      setWenFrase(tr('No logro usar el micrófono', "I can't get the microphone to work"));
      setWenMin('error');
      showToast(tr('No se pudo abrir el micrófono: ', 'Could not open microphone: ') + (e.message || e));
    }
  };

  useEffect(() => { voiceRef.current = toggleVoice; });

  // La burbuja queda pegada hasta que el ciclo de voz termina de verdad,
  // y no se cierra antes de ~800 ms desde que dejó de haber actividad.
  useEffect(() => {
    // Mientras suena su voz la burbuja no se cierra, aunque el estado
    // vuelva a reposo antes de tiempo.
    if (wenState !== 'reposo' || speaking) { setBubbleVisible(true); return; }
    if (!bubbleVisible) {
      invoke('unload_whisper_model').catch(() => {});
      return;
    }
    const timer = setTimeout(() => setBubbleVisible(false), 800);
    return () => clearTimeout(timer);
  }, [wenState, bubbleVisible, speaking]);

  // Cierres de seguridad: el error se despide solo y «pensando» no se queda colgado.
  useEffect(() => {
    if (wenState === 'error') {
      const t = setTimeout(() => setWenMin('reposo'), 3500);
      return () => clearTimeout(t);
    }
    if (wenState === 'pensando') {
      const t = setTimeout(() => setWenMin('reposo'), 20000);
      return () => clearTimeout(t);
    }
  }, [wenState]);

  // ── Render panel ──
  const renderPanel = () => {
    switch (panel) {
      case 'asistente': return <ChatPanel chat={chat} onSend={sendChat} aiEnabled={aiReady} speaking={speaking} lang={lang} memory={memory} onForget={() => setName('')} />;
      case 'musica':    return <MusicaPanel media={media} onControl={controlMedia} lang={lang} />;
      case 'sistema':   return <SistemaPanel stats={stats} lang={lang}
        alwaysOnTop={alwaysOnTop} setAlwaysOnTop={setAlwaysOnTop}
        autoHide={autoHide} setAutoHide={setAutoHide}
        systemAlerts={systemAlerts} setSystemAlerts={setSystemAlerts}
        quiet={quiet} setQuiet={setQuiet} />;
      case 'agenda':    return <AgendaPanel now={now} upcomingEvents={upcomingEvents} agendaItems={agendaItems} onAddLocalEvent={handleAddLocalEvent} onDeleteLocalEvent={deleteLocalEvent} lang={lang} />;
      case 'tareas':    return <TareasPanel tasks={tasks} setTasks={setTasks} onDelete={i => {
        const t = tasks[i];
        if (t?.due) clearNotice('t:' + t.t + ':' + t.due);
        setTasks(ts => ts.filter((_, j) => j !== i));
      }} lang={lang} />;
      case 'notas':      return <NotasPanel notes={notes} setNotes={setNotes} lang={lang} />;
      case 'calendario': return <CalendarioPanel now={now} lang={lang} />;
      case 'buscador':   return <BuscadorPanel apps={appsList} onToast={showToast} lang={lang} />;
      case 'clima':      return <ClimaPanel weather={weather} city={weatherCity} onCity={setWeatherCity} lang={lang} />;
      case 'pomodoro':   return <PomodoroPanel pomo={pomo} onStart={pomoStart} onPause={pomoPause} onReset={pomoReset} onMode={pomoMode} lang={lang} />;
      case 'github':     return <GithubPanel user={githubUser} setUser={setGithubUser} events={ghEvents} recent={ghRecent} error={ghError} label={ghLabel} lang={lang} />;
      case 'limites':    return <LimitesPanel limits={aiLimits} error={limitsError} lang={lang} />;
      default: return null;
    }
  };

  const ajustesProps = {
    edge, setEdge, size, setSize, theme, setTheme,
    calConfig, setCalConfig, aiConfig, setAiConfig,
    onSaveCal: saveCal, onSaveAi: saveAi, onTestVoice: testVoice,
    alwaysOnTop, setAlwaysOnTop, autoHide, setAutoHide,
    weatherCity, setWeatherCity, githubUser, setGithubUser,
    meetingMode, setMeetingMode, systemAlerts, setSystemAlerts,
    quiet, setQuiet,
    monitors, monitorIndex, setMonitorIndex,
    lang, setLang,
    profiles, saveProfile, applyProfile, resetProfile,
    autostart, setAutostart: async value => {
      const next = typeof value === 'function' ? value(autostart) : value;
      if (next === autostart) return;
      try {
        await invoke('set_autostart', { enabled: next });
        setAutostart(next);
        showToast(next ? tr('Barra se iniciará con Windows', 'Barra will start with Windows') : tr('Barra ya no se iniciará con Windows', 'Barra will no longer start with Windows'));
      } catch (e) { showToast(tr('No se pudo cambiar el arranque: ', 'Could not change startup: ') + localizeError(e?.message || e, lang)); }
    },
    aiModels: chatModels, aiModelsError, sttModels,
    whisperModels, whisperModel, setWhisperModel, downloadingModel,
    onDownloadModel: downloadModel, onRefreshModels: loadWhisperModels,
    updater,
    showToast
  };

  const voiceLabel = listening
    ? tr('Escuchando… clic o Alt+M para terminar', 'Listening… click or Alt+M to stop')
    : tr('Asistente de voz (Alt+M)', 'Voice assistant (Alt+M)');
  const addModulesLabel = tr('Añadir / quitar módulos', 'Add / remove modules');
  const settingsLabel = tr('Ajustes de la barra', 'Bar settings');
  const resolvedTheme = theme === 'system' ? (systemLight ? 'light' : 'dark') : theme;

  return (
    <main className={'app ' + (resolvedTheme === 'light' ? 'light ' : '') + (size === 's' ? 'size-s ' : '') + (size === 'l' ? 'size-l ' : '')} data-edge={edge}>
      <h1 className="sr-only">Barra</h1>
      <div className="wrap" style={edge === 'top' ? { top: 0 } : { bottom: 0 }}>
        <AnimatePresence mode="wait">
          {panel && (
            <motion.div
              key={panel}
              initial={{ opacity: 0, y: edge === 'top' ? -14 : 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: edge === 'top' ? -10 : 10, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              ref={dialogRef}
              className="panel"
              role="dialog"
              aria-label={MODULES[panel] ? (lang === 'en' ? MODULES[panel].en : MODULES[panel].label) : ''}
            >
              <div className="panel-tools">
                {panel === 'asistente' && (
                  <button className="panel-close" onClick={clearChat} disabled={chat.length <= 1}
                    title={t(lang, 'clearChat')} aria-label={t(lang, 'clearChat')}>
                    <Trash2 size={14} />
                  </button>
                )}
                <button className="panel-close" onClick={() => setPanel(null)} title={t(lang, 'closePanel')} aria-label={t(lang, 'closePanel')}>
                  <X size={14} />
                </button>
              </div>
              {renderPanel()}
            </motion.div>
          )}
        </AnimatePresence>

        {hoverTip && (
          <motion.div className="assistant-tip" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {hoverTip}
          </motion.div>
        )}

        <div className="dock-anchor">
          {(bubbleVisible || wenState !== 'reposo' || speaking) && (
            <div className={`speaking-bubble call-card is-${wenState}` + (wenState === 'error' ? ' has-error' : '')}
              role="status" aria-live="polite">
              <WenAvatar size={240} estado={wenState} lang={lang} />
              <div className="call-name">Wen</div>
              <div className="call-status">
                {wenState === 'error' && wenFrase ? wenFrase
                  : wenState === 'escuchando' ? tr('Escuchando…', 'Listening…')
                  : wenState === 'pensando' ? tr('Pensando…', 'Thinking…')
                  : wenState === 'hablando' ? tr('Hablando', 'Speaking')
                  : tr('En línea', 'Online')}
              </div>
              <div className="call-actions">
                <button className={'call-btn' + (listening ? ' active' : '')} onClick={toggleVoice}
                  onMouseDown={e => e.stopPropagation()}
                  title={voiceLabel} aria-label={voiceLabel} aria-pressed={listening}>
                  <Mic size={20} />
                </button>
                <button className="call-btn" onMouseDown={e => e.stopPropagation()}
                  onClick={() => setPanel('asistente')}
                  title={tr('Escribir', 'Type')} aria-label={tr('Escribir', 'Type')}>
                  <Keyboard size={20} />
                </button>
                <button className="call-btn hangup" onMouseDown={e => e.stopPropagation()}
                  onClick={() => { stopSpeech(); setBubbleVisible(false); setWenMin('reposo'); }}
                  title={tr('Colgar', 'Hang up')} aria-label={tr('Colgar', 'Hang up')}>
                  <PhoneOff size={20} />
                </button>
              </div>
            </div>
          )}
          <div className={'dock' + (widgets.length >= 10 ? ' muchos' : '')} onMouseDown={startDrag} role="toolbar" aria-label={tr('Módulos de la barra', 'Bar modules')}
            onWheel={e => {
              const el = e.currentTarget;
              if (el.scrollWidth > el.clientWidth && e.deltaY) el.scrollLeft += e.deltaY;
            }}>
          <span className="grip" data-tauri-drag-region onMouseDown={startDrag} title={tr('Arrastrar barra', 'Drag bar')}>
            <GripVertical size={16} />
          </span>
          {queued > 0 && (
            <button className="tile icon queued-badge" onClick={releaseQueued}
              data-tauri-drag-region="false" onMouseDown={e => e.stopPropagation()}
              title={tr(`${queued} avisos pendientes`, `${queued} pending alerts`)}
              aria-label={tr(`${queued} avisos pendientes. Pulsar para mostrarlos.`, `${queued} pending alerts. Click to show them.`)}>
              <Bell size={16} />
              <span className="queued-count" aria-hidden="true">{queued}</span>
            </button>
          )}
          <button className={'tile icon ' + (listening ? 'listening' : '')} onClick={toggleVoice}
            data-tauri-drag-region="false"
            onMouseDown={e => e.stopPropagation()}
            title={voiceLabel} aria-label={voiceLabel} aria-pressed={listening}>
            {listening
              ? <Square size={14} fill="currentColor" />
              : <WenAvatar size={26} mini estado="reposo" lang={lang} />}
          </button>
          <div className="sep" data-tauri-drag-region />
          <div className="widgets">
            {widgets.map((id, idx) => {
              if (!MODULES[id]) return null;
              const ModIcon = MODULES[id].icon;
              const name = lang === 'en' ? MODULES[id].en : MODULES[id].label;
              return (
                <motion.button
                  key={id} layout
                  whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                  className={'tile ' + (panel === id ? 'active ' : '') + (id === 'sistema' && systemHot ? 'alert ' : '')
                    + (compact.includes(id) ? 'compact ' : '')
                    + (dragId === id ? 'dragging ' : '')
                    + (dropTarget?.id === id ? (dropTarget.after ? 'drop-after' : 'drop-before') : '')}
                  data-widget={id} draggable
                  title={`${name} · Ctrl+${idx + 1}`}
                  aria-label={name}
                  aria-pressed={panel === id}
                  aria-keyshortcuts={`Control+${idx + 1} Control+ArrowLeft Control+ArrowRight`}
                  onDragStart={e => {
                    setDragId(id);
                    try {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', id);
                    } catch {}
                  }}
                  onDragEnd={() => { setDragId(null); setDropTarget(null); }}
                  onDragOver={e => {
                    e.preventDefault();
                    if (!dragId || dragId === id) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    setDropTarget({ id, after: e.clientX > r.left + r.width / 2 });
                  }}
                  onDragLeave={e => {
                    if (e.currentTarget.contains(e.relatedTarget)) return;
                    setDropTarget(d => (d?.id === id ? null : d));
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    const target = dropTarget;
                    setDragId(null);
                    setDropTarget(null);
                    moveWidget(dragId, target?.id || id, target?.after || false);
                  }}
                  onClick={() => setPanel(panel === id ? null : id)}
                  onMouseEnter={() => { if (id === 'asistente') setHoverTip(greeting(nextEvent, tasks)); }}
                  onMouseLeave={() => setHoverTip('')}
                >
                  <span className="glyph">
                    <ModIcon size={16} />
                  </span>
                  <span className="lines">
                    <span className="t1">
                      {id === 'musica' && media ? media.title : (lang === 'en' ? MODULES[id].en : MODULES[id].label)}
                    </span>
                    <span className="t2">
                      {id === 'sistema'
                        ? `CPU ${pad(Math.round(stats.cpu))}% · RAM ${pad(Math.round(stats.ram))}% · GPU ${pad(Math.round(stats.gpus?.[0]?.usage || 0))}%`
                        : id === 'musica'
                        ? (media ? `${media.is_playing ? '▶ ' : '❚❚ '}${media.artist || media.app_name}` : tr('Sin reproducción', 'Nothing playing'))
                        : id === 'tareas'
                        ? `${tasks.filter(t => !t.done).length} ${tasks.filter(t => !t.done).length === 1 ? tr('pendiente', 'pending') : tr('pendientes', 'pending')}`
                        : id === 'agenda'
                        ? eventInfo(now, nextEvent, lang).wait
                        : id === 'asistente'
                        ? (aiReady ? tr('IA · en línea', 'AI · online') : tr('Local · sin envío', 'Local · no upload'))
                        : id === 'clima'
                        ? (weather?.error
                            ? (weather.error === 'notfound' ? tr('Ciudad no encontrada', 'City not found') : tr('Sin conexión', 'Offline'))
                            : weather ? `${weather.temp}° · ${describeWeather(weather.code, lang)}` : weatherCity ? tr('Cargando…', 'Loading…') : tr('Sin ciudad', 'No city'))
                        : id === 'pomodoro'
                        ? `${fmtTime(pomo.remaining)} · ${pomo.running ? tr('En curso', 'Running') : pomo.mode === 'focus' ? tr('Enfoque', 'Focus') : tr('Descanso', 'Break')}`
                        : id === 'github'
                        ? (githubUser ? `${ghRecent.length} ${tr('eventos', 'events')} · 24 h` : tr('Sin usuario', 'No user'))
                        : id === 'limites'
                        ? (aiLimits ? `Req ${aiLimits.requests_remaining ?? '—'} · Tok ${aiLimits.tokens_remaining ?? '—'}` : limitsError ? tr('Sin datos', 'No data') : tr('Cargando…', 'Loading…'))
                        : ''}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </div>
          <div className="sep" data-tauri-drag-region />
          <div className="dock-actions">
            {import.meta.env.DEV && (
              <button className="ctrl" title={tr('Recargar vista', 'Reload view')}
                aria-label={tr('Recargar vista', 'Reload view')}
                onClick={() => window.location.reload()}>
                <RefreshCw size={16} />
              </button>
            )}
            {updater.available && (
              <button className={'ctrl update' + (updater.status !== 'available' ? ' busy' : '')}
                title={updater.version ? tr(`Actualizar a ${updater.version}`, `Update to ${updater.version}`) : tr('Actualizar', 'Update')}
                aria-label={updater.version ? tr(`Actualizar a ${updater.version}`, `Update to ${updater.version}`) : tr('Actualizar', 'Update')}
                disabled={updater.status !== 'available'}
                onClick={() => updater.install()}>
                <ArrowDownToLine size={16} />
                {updater.status === 'downloading' && <span className="update-pct">{updater.progress}%</span>}
              </button>
            )}
            <button className="ctrl" title={addModulesLabel} aria-label={addModulesLabel} aria-haspopup="dialog" onClick={() => { setPicker(true); setPanel(null); }}>
              <Plus size={16} />
            </button>
            <button className={'ctrl ' + (settings || panel === 'ajustes' ? 'active' : '')}
              title={settingsLabel} aria-label={settingsLabel} aria-haspopup="dialog" onClick={() => { setSettings(true); setPanel(null); }}>
              <Settings size={16} />
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* Picker de módulos */}
      <AnimatePresence>
        {picker && (
          <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={e => { if (e.target === e.currentTarget) setPicker(false); }}>
            <motion.div ref={dialogRef} className="modal picker"
              role="dialog" aria-modal="true" aria-label={tr('Módulos', 'Modules')}
              initial={{ opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}>
              <button className="close" onClick={() => setPicker(false)} aria-label={t(lang, 'closePanel')}><X size={16} /></button>
              <h2>{tr('Módulos', 'Modules')}</h2>
              <div className="sub">{tr('Personaliza qué módulos ver en la barra', 'Choose which modules appear on the bar')}</div>
              <div className="picker-grid">
                {Object.entries(MODULES).map(([id, m]) => {
                  const active = widgets.includes(id);
                  const isCompact = compact.includes(id);
                  const Icon = m.icon;
                  return (
                    <div key={id} className={'module-card ' + (active ? 'active' : '')}>
                      <label className="module-toggle">
                        <input type="checkbox" checked={active}
                          onChange={() => setWidgets(ws => ws.includes(id) ? ws.filter(x => x !== id) : [...ws, id])} />
                        <span className="module-glyph"><Icon size={22} /></span>
                        <span className="module-copy"><strong>{lang === 'en' ? m.en : m.label}</strong><small>{lang === 'en' ? m.descEn : m.desc}</small></span>
                      </label>
                      {active && (
                        <button type="button" className={'module-compact' + (isCompact ? ' on' : '')}
                          aria-pressed={isCompact}
                          aria-label={`${lang === 'en' ? m.en : m.label}: ${isCompact ? tr('Mostrar icono y texto', 'Show icon and text') : tr('Mostrar solo el icono', 'Show only the icon')}`}
                          title={isCompact ? tr('Mostrar icono y texto', 'Show icon and text') : tr('Mostrar solo el icono', 'Show only the icon')}
                          onClick={() => toggleCompact(id)}>
                          {isCompact ? <Type size={13} /> : <Square size={13} />}
                        </button>
                      )}
                    </div>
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
            <motion.div ref={dialogRef} className="modal"
              role="dialog" aria-modal="true" aria-label={t(lang, 'settingsTitle')}
              initial={{ opacity: 0, scale: 0.94, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}>
              <button className="close" onClick={() => setSettings(false)} aria-label={t(lang, 'closePanel')}><X size={16} /></button>
              <AjustesForm {...ajustesProps} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div className="toast" role="status" aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }} transition={{ duration: 0.18 }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
