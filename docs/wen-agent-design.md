# Wen como agente — Diseño (clean slate)

## Principios

1. **Un solo cerebro.** Wen decide y actúa en un bucle; no hay «modo local» y «modo API» separados ni prompts por tipo de acción.
2. **Herramientas reales en Rust.** El agente vive en `src-tauri`; la UI solo envía texto/audio y muestra resultados.
3. **Local primero, API cuando hay.** Si no hay proveedor, un enrutador local con intenciones reales hace lo que pueda; con API, el mismo bucle usa herramientas.
4. **Voz = un flujo.** Micrófono → transcripción (Whisper local o API) → agente → voz (edge-tts, respaldo SAPI).
5. **Cero parches.** Se eliminan `handleBarCommand`, los prompts `event/task/app`, las respuestas `tr(...)` y el router de regex.

## Arquitectura

```
        ┌─────────────────────────────────────────────────────────┐
        │  UI (React)                                             │
        │  dock + panel Wen: texto / micrófono / altavoz          │
        │  invoke('wen_input', { text, speak })  ───────────────┐  │
        │  invoke('wen_transcribe_pcm', ...) ─────────────────┐ │  │
        └─────────────────────────────────────────────────────┼─┼──┘
                                                              │ │
                                                              ▼ ▼
        ┌─────────────────────────────────────────────────────────┐
        │  Rust: wen.rs  (ún cerebro)                             │
        │                                                         │
        │  wen_input ─► contexto ─► [API o enrutador local]        │
        │                  │              │                       │
        │                  │        decide accion(es)             │
        │                  ▼              ▼                       │
        │            herramientas ─► ejecuta ─► observa resultado │
        │                  │              │                       │
        │                  └──────┬───────┘                       │
        │                         ▼                               │
        │              texto final (corto) ─► speak_text          │
        └─────────────────────────────────────────────────────────┘
                         │                    │
        ┌────────────────▼──────┐   ┌──────────▼──────────────────┐
        │ Herramientas          │   │ Proveedores                 │
        │ calendars.add/list    │   │ LLM OpenAI-compatible        │
        │ tasks.add/list/done   │   │ Whisper local (ggml)         │
        │ notes.write/read      │   │ edge-tts / SAPI              │
        │ music.play/pause/next │   └──────────────────────────────┘
        │ apps.open/find        │
        │ settings.get/set      │
        │ system.stats          │
        │ weather.current       │
        │ memory.remember/forget│
        └───────────────────────┘
```

## Herramientas (contrato único)

Cada herramienta: `name`, `description`, `input` (JSON), `execute` → `result` (JSON).
El modelo recibe la lista y devuelve llamadas; el bucle las ejecuta y le devuelve los resultados hasta que responda en texto.

| Herramienta | Acción | Datos |
|---|---|---|
| `task_add` | crear tarea | título, fecha/hora opcional |
| `task_list` | listar pendientes | — |
| `task_done` | marcar hecha | índice/título |
| `event_add` | crear evento local | título, inicio, fin |
| `event_list` | próximos eventos | — |
| `note_write` / `note_read` | notas | texto |
| `app_open` | abrir aplicación | nombre |
| `media_control` | play/pause/next/prev | acción |
| `setting_set` | tema, borde, idioma, silencio… | clave/valor |
| `system_stats` | CPU/RAM/GPU | — |
| `weather_now` | clima actual | ciudad |
| `memory` | recordar nombre/dato | texto |

Acciones sensibles (borrar eventos, cambiar ajustes críticos) requieren confirmación explícita.

## Enrutador local (sin API)

- Normaliza acentos y minúsculas; entiende **`agendar`, `tarea`, `nota`, `abrir`, `pon música`, `¿qué hora es?`, `clima`, `recuerda que...`, `cómo te llamas`**.
- Extrae fecha y hora (`mañana`, `pasado mañana`, días de la semana, `a las 10:30`, `dd/mm`).
- Ejecuta la herramienta correspondiente y responde con el resultado real: «Agendado: dentista mañana a las 10:30. Te aviso una hora antes.»
- Si no entiende: pregunta **una** cosa concreta, nunca repite la misma frase.

## Prompt del agente (uno solo, bilingüe)

- Identidad: «Eres Wen, asistente de Barra.»
- Reglas: breve (≤3 frases), español o inglés según interfaz, horas sin ceros (`a las 10`), no inventes datos, no afirmes haber guardado sin ejecutar la herramienta, pide confirmación para acciones sensibles.
- Contexto inyectado: nombre del usuario, hora local, tareas pendientes, próximos eventos, ciudad, estado del sistema.
- Herramientas disponibles como esquemas; el modelo decide.

## Voz

1. `wen_transcribe_pcm` (Whisper local) o `voice::transcribe_audio` (API).
2. `wen_input` → agente → texto final.
3. `speak_text` (edge-tts) → respaldo `speak_sapi` local.
4. Un solo toast de estado: «Escuchando → Transcribiendo → Pensando → Hablando».

## Baja de parches (archivos a eliminar o vaciar)

| Archivo / código | Acción |
|---|---|
| `handleBarCommand` en `App.jsx` | eliminar |
| `respond()` en `utils/helpers.js` | eliminar (lo sustituye el enrutador local) |
| prompts `event/task/app` en `ask_ai` | eliminar; un solo `ask_agent` |
| `agent.rs`, `agent_bridge.rs`, `agentTools.js` (pruebas) | eliminar y rehacer limpio |
| `tr('Pensando…')` y respuestas sueltas | sustituir por resultado del agente |
| lógica de voz duplicada en `App.jsx` | mover a `wen.rs` + un solo `speak_text` |

## Fases

1. **Fundamentos**: módulo `wen.rs`, tipos y contrato de herramientas, comandos Tauri, prompt único.
2. **Herramientas**: implementar las 12 sobre los comandos existentes.
3. **Enrutador local**: intenciones + fechas + ejecución, con tests.
4. **Bucle con API**: una llamada, ejecutar herramientas, re-llamar con resultados, texto final.
5. **Voz integrada**: transcripción y síntesis en un solo flujo; quitar el código viejo.
6. **Limpieza**: borrar parches y pruebas, tests de regresión, documentación.

## Decisiones confirmadas

- Cerebro en **Rust**.
- Sin API: **enrutador local con intenciones reales**.
- Interacción: **escucha y habla**.
