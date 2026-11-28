# Roadmap de Mejoras — Barra App (Inspirado en Lumabar)

Este documento recoge las fases de evolución planificadas para transformar **Barra App** en un dock inteligente y modular para Windows 10/11.

---

## Fase 1: Pulido Visual y Acabado Pro ✅ (Completada)
- [x] Sustitución de glifos Unicode por iconografía vectorial con **`lucide-react`**.
- [x] Transiciones suaves y micro-interacciones con **`framer-motion`** (apertura de paneles, modales y toasts).
- [x] Estética Windows 11 Fluent Design (sombras, brillos, desenfoque, modos claro y oscuro calibrados).
- [x] Contenedor de barra dinámico (hasta 1600 px) con controles protegidos (`+` y `⚙`) que nunca se recortan.
- [x] Módulo de **Ajustes** disponible tanto en el botón rápido del dock como en formato píldora.

---

## Fase 2: Multimedia Nativa + Asistente con Agenda Real ✅ (Completada)
- [x] **Widget Multimedia (*Now Playing*)**:
  - Integración nativa con **Windows SMTC** (*GlobalSystemMediaTransportControlsSessionManager*) en Rust.
  - Detección automática de canción, artista y estado (Reproduciendo / Pausado) desde Spotify, Chrome, Edge, VLC, etc.
  - Botones directos de **Anterior / Play-Pause / Siguiente** tanto en el panel como en la barra.
- [x] **Asistente con Agenda Real (Fix)**:
  - Corrección del flujo de agendamiento: cuando se pide agendar una cita/evento (por texto o voz), la IA (`mode: "event"`) o el parser local extrae título y fecha/hora exacta.
  - Persistencia de **Eventos Locales** combinados con los eventos de **Google Calendar (iCal)**.
  - Notificación nativa de Windows programada 1 hora antes del evento y actualización inmediata en el widget **Eventos** del dock.
  - Gestión de eventos desde el panel de Agenda (ver lista de próximos eventos, crear manualmente y eliminar).

---

## Fase 3: Arquitectura, Ventanas y Rendimiento ✅ (Completada)
- [x] **Optimización de `system_stats.rs`**:
  - Hilo en segundo plano con `OnceLock<Arc<Mutex<SystemStats>>>` que muestrea CPU/RAM/GPU cada 1,5 s; el comando Tauri lee del caché sin bloquear.
- [x] **Optimización de TTS**:
  - `speakText()` usa `window.speechSynthesis` (Web Speech API, latencia cero) con fallback al comando Rust `speak`. Se elimina el `powershell.exe` de ~500 ms.
- [x] **Siempre visible y Auto-ocultar**:
  - Toggle *Siempre visible* llama a `winRef.current.setAlwaysOnTop(bool)` vía Tauri Window API (permiso `core:window:allow-set-always-on-top`).
  - Toggle *Auto-ocultar*: al alejar el cursor la barra se reduce a 2 px; al acercarse recupera altura (600 ms de gracia, cancelable).
  - Ambas preferencias se persisten en `localStorage`.
- [x] **Modularización del Frontend**:
  - `App.jsx` refactorizado: importa `MODULES`/`DEFAULT_WIDGETS` de `modules.js`, todas las utilidades de `utils/helpers.js` y tres custom hooks (`useSystemStats`, `useMedia`, `useCalendar`).
  - Componentes de panel definidos localmente (ChatPanel, MusicaPanel, TareasPanel, SistemaPanel, AgendaPanel, NotasPanel, CalendarioPanel, BuscadorPanel, AjustesForm) listos para extraer a ficheros independientes en el futuro.
  - Build verificado: `npm run build` ✅ — 432 kB en 4 s.

---

## Fase 4: Ecosistema y Automatizaciones Conectadas ✅ (Completada)
- [x] **Widget de Clima en Vivo**: Integración con Open-Meteo (sin necesidad de API keys).
- [x] **Temporizador Pomodoro / Enfoque**: Reloj en la barra con avisos de descanso.
- [x] **Widgets para Developers / IA**: Monitor de actividad de GitHub y cuotas de APIs de IA (Groq).
- [x] **Connected Automations**:
  - *Modo Reunión*: Pausar la música automáticamente cuando un evento de la Agenda esté por empezar (5 min antes).
  - *Alerta de sistema*: Resaltar el módulo Sistema si CPU o GPU superan el 90% de uso sostenido (3 muestras).
