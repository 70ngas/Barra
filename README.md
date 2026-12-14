![Barra](docs/assets/logo-header.svg)

**Un dock flotante para Windows 10/11 que convive con tu barra de tareas y pone lo que consultas a diario en el borde de la pantalla.**

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white), ![Tauri](https://img.shields.io/badge/Tauri-2.12-24C8DB?logo=tauri&logoColor=white), ![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white), ![Rust](https://img.shields.io/badge/Rust-stable-DEA584?logo=rust&logoColor=white), [![Stars](https://img.shields.io/github/stars/70ngas/Barra?style=social)](https://github.com/70ngas/Barra/stargazers) ![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

Descarga el instalador (`Barra_0.6.13_x64-setup.exe`) desde [Releases](https://github.com/70ngas/Barra/releases).

![Vista de Barra con sus módulos](docs/assets/hero.svg)

## English

Barra is a floating dock for Windows 10/11 that lives alongside your taskbar and puts what you check every day at the edge of your screen: Wen, its AI assistant with an animated 3D portrait, voice dictation, music controls, system stats, calendar, tasks, notes, full weather and more. Interface in Spanish and English, and Wen works in both. No account, no telemetry — everything runs locally.
It updates itself: when a new release is out, an arrow appears in the bar and a button in Settings → Updates.

Download the installer (`Barra_0.6.13_x64-setup.exe`) from [Releases](https://github.com/70ngas/Barra/releases).

## ¿Qué es?

Barra es una aplicación de escritorio que coloca una **barra inteligente** en el borde superior o inferior de la pantalla. No modifica Windows ni sustituye la barra de tareas: puedes seguir usándola con normalidad y mover la barra donde quieras arrastrando el tirador.

Los módulos muestran información **en vivo** y se pueden añadir, quitar y reordenar desde el botón `+`, arrastrando y soltando o con Ctrl+←/→.

Su asistente, **Wen**, tiene un retrato 3D animado en el dock y en su panel —parpadea, mira al pensar, articula al hablar y se inclina atenta cuando le hablas—, memoria local de lo que le pides recordar, y responde por voz y por chat en español e inglés.
![Wen en sus cinco estados](docs/assets/wen-estados.svg)
Wen en sus cinco estados: reposo, escuchando, pensando, hablando y error.

## Novedades en la 0.6.13

- **Wen responde mucho antes:** ya no carga las ~20 herramientas en cada mensaje —solo las que tu petición necesita—, el modelo se calienta al pulsar el micrófono y se mantiene despierto media hora. Un saludo pasó de unos 20 segundos a la mitad.
- **Habla frase a frase:** en vez de sintetizar la respuesta entera antes de sonar, Wen dice la primera frase mientras prepara la siguiente, así empieza a hablar antes en respuestas largas.
- **Boca y aura con su voz real:** al hablar, la boca se abre cuando suena su voz y se cierra en las pausas, el retrato se acerca con el volumen y las ondas brillan con ella. Las preguntas suben un poco el tono y las exclamaciones aceleran apenas.
- **Sin mezclar idiomas:** la instrucción de idioma cubre todas las frases de la respuesta, en español e inglés.

Historial completo de cambios en [CHANGELOG.md](CHANGELOG.md) y en [Releases](https://github.com/70ngas/Barra/releases).

## Funcionalidades

| Módulo | Qué hace |
|---|---|
| **Asistente (Wen)** | Chat con cualquier API compatible con OpenAI o modelo local (Ollama), con tus datos locales como contexto. Retrato 3D animado, memoria local y acciones por voz, en español e inglés. |
| **Voz** | Dictado por micrófono y respuesta hablada con voz natural (Elvira, Edge TTS). Grabación de hasta 15 s. |
| **Música** | Control global de reproducción mediante Windows SMTC (Spotify, Edge, VLC…). |
| **Sistema** | CPU, RAM y GPU reales, con alerta si se superan los umbrales. Controles rápidos. |
| **Eventos** | Calendario iCal + eventos locales, con avisos 1 hora antes. |
| **Tareas** | Lista de pendientes con fecha, hora y recordatorio. |
| **Notas** | Texto libre guardado en el equipo. |
| **Calendario** | Vista mensual. |
| **Buscador** | Busca y abre aplicaciones del Menú Inicio. |
| **Clima** | Tiempo en vivo de cualquier ciudad desde Open-Meteo, sin clave de API. |
| **Enfoque** | Pomodoro de 25/5 minutos con avisos de descanso. |
| **GitHub** | Actividad pública reciente de un usuario. |
| **Cuotas IA** | Límites reales devueltos por la API configurada. |

### Ajustes y comportamiento

- Borde **arriba/abajo**, tres tamaños (s/m/l) y tema claro/oscuro, **«Según Windows»** o alto contraste.
- Interfaz en **español e inglés**, con selector en Ajustes. Wen responde en inglés cuando la interfaz está en English.
- **Perfiles de barra:** guarda y aplica tu propia configuración del dock.
- **Siempre visible** y **auto-ocultar** al alejar el cursor.
- Se oculta cuando otra aplicación va a pantalla completa.
- **Atajos globales:** Alt+Espacio (Asistente), Alt+B (Buscador), Alt+P (Enfoque) y Alt+M (micrófono).
- **Actualizaciones automáticas:** una flecha en la barra y un botón en **Ajustes → Actualizaciones** avisan cuando hay una versión nueva en GitHub.
- Icono en la **bandeja del sistema** (mostrar/ocultar, ajustes y salir), arranque automático con Windows y soporte **multi-monitor**.
- Modo compacto por módulo.
- Proveedor de IA **genérico**: clave, URL base y modelos detectados desde `/models`.
- Ciudad del clima y usuario de GitHub configurables.
- Proveedor de voz configurable (modelo STT e idioma).

### Automatizaciones y avisos

- **Modo Reunión:** pausa la música 5 minutos antes de un evento.
- **Alerta de sistema:** si CPU o GPU superan el 90 % de forma sostenida, la barra resalta el módulo, avisa y vuelve al frente.
- **Recordatorios proactivos:** resumen diario, tareas sin fecha y cuota de IA baja, sin necesidad de activar el Modo Reunión.
- **Aviso de lluvia** ligado a eventos y **horas de silencio** con avisos en cola.

## Instalación

1. Descarga el instalador (`Barra_0.6.13_x64-setup.exe`) desde **[Releases](https://github.com/70ngas/Barra/releases/latest)**.
2. Ejecútalo: se instala para el usuario actual, sin necesidad de administrador.
3. El asistente te permite **elegir los módulos** antes de terminar.
4. Abre Barra desde el menú Inicio o el acceso directo del escritorio.

Se instala encima de la versión anterior sin perder la configuración.

Requiere **Windows 10/11** y WebView2 (incluido o instalado automáticamente).

## Compilar desde el código

Necesitas **Node.js**, **Rust stable** y **Visual Studio Build Tools** con el workload de C++.

```powershell
npm install
npm run tauri dev # desarrollo
npm run tauri build # genera el instalador NSIS
```

El instalador queda en `src-tauri\target\release\bundle\nsis\`.

> Si tu antivirus bloquea los ejecutables generados, añade la carpeta `src-tauri\target` a las exclusiones.

## Privacidad

- Sin cuenta, servidor propio ni telemetría.
- La configuración de IA y calendario se guarda en `%APPDATA%\barra`.
- La clave API y la URL iCal **no están en este repositorio**.
- Cada módulo habla directamente con su servicio; el clima y los eventos son de solo lectura.
- Los audios temporales de voz van a `%TEMP%\barra-voice` y se limpian al arrancar la app y antes de cada nueva síntesis.

## Estructura

- `src/` — interfaz React, hooks y estilos.
- `src-tauri/src/` — comandos Rust (sistema, multimedia, voz, calendario, apps).
- `src-tauri/nsis/` — plantilla, textos en español e imágenes del instalador.
- `docs/assets/` — logo y capturas usadas en este README.
- `CHANGELOG.md` — historial completo de cambios por versión.

## ¿Te resulta útil?

Una ⭐ en el repositorio ayuda a que más personas descubran Barra: [![Star en GitHub](https://img.shields.io/github/stars/70ngas/Barra?style=social)](https://github.com/70ngas/Barra/stargazers)

## Estado

La interfaz está en **español e inglés**. Wen responde en inglés cuando la interfaz está en English.

## Contribuir

¿Tienes una idea o encontraste un error? Abre un [issue](https://github.com/70ngas/Barra/issues) o envía un pull request. Toda ayuda es bienvenida.
