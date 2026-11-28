<div align="center">

<img src="docs/assets/logo.png" width="96" alt="Logo de Barra" />

# Barra

**Un dock flotante para Windows 10/11 que convive con tu barra de tareas y pone lo que consultas a diario en el borde de la pantalla.**

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-2.12-24C8DB?logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-stable-DEA584?logo=rust&logoColor=white)
[![Stars](https://img.shields.io/github/stars/70ngas/Barra?style=social)](https://github.com/70ngas/Barra/stargazers) ![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

Descarga el instalador (`Barra_0.1.0_x64-setup.exe`) desde [Releases](https://github.com/70ngas/Barra/releases).

<img src="docs/assets/hero.png" width="100%" alt="Vista de Barra con sus módulos" />

<img src="docs/assets/barra.png" width="100%" alt="La barra con sus módulos" />
<sub>La barra con sus módulos: asistente, música, sistema, eventos, tareas y clima</sub>

</div>

## English

Barra is a floating dock for Windows 10/11 that lives alongside your taskbar and puts what you check every day at the edge of your screen: an AI assistant, voice dictation, music controls, system stats, calendar, tasks, notes, weather and more. No account, no telemetry — everything runs locally.
Download the installer (`Barra_0.1.0_x64-setup.exe`) from [Releases](https://github.com/70ngas/Barra/releases).

## ¿Qué es?

Barra es una aplicación de escritorio que coloca una **barra inteligente** en el borde superior o inferior de la pantalla. No modifica Windows ni sustituye la barra de tareas: puedes seguir usándola con normalidad y mover la barra donde quieras arrastrando el tirador.

Los módulos muestran información **en vivo** y se pueden añadir, quitar y reordenar desde el botón `+`.

## Funcionalidades

| Módulo | Qué hace |
|---|---|
| **Asistente** | Chat con cualquier API compatible con OpenAI, con tus datos locales como contexto. |
| **Voz** | Dictado por micrófono y respuesta hablada con voz natural (Elvira, Edge TTS). |
| **Música** | Control global de reproducción mediante Windows SMTC (Spotify, Edge, VLC…). |
| **Sistema** | CPU, RAM y GPU reales, con alerta si se superan los umbrales. |
| **Eventos** | Calendario iCal + eventos locales, con avisos 1 hora antes. |
| **Tareas** | Lista de pendientes con fecha, hora y recordatorio. |
| **Notas** | Texto libre guardado en el equipo. |
| **Calendario** | Vista mensual. |
| **Buscador** | Busca y abre aplicaciones del Menú Inicio. |
| **Clima** | Tiempo en vivo desde Open-Meteo, sin clave de API. |
| **Enfoque** | Pomodoro de 25/5 minutos con avisos de descanso. |
| **GitHub** | Actividad pública reciente de un usuario. |
| **Cuotas IA** | Límites reales devueltos por la API configurada. |

### Ajustes y comportamiento

- Borde **arriba/abajo**, tres tamaños y tema claro/oscuro.
- **Siempre visible** y **auto-ocultar** al alejar el cursor.
- Se oculta cuando otra aplicación va a pantalla completa.
- Proveedor de IA **genérico**: clave, URL base y modelos detectados desde `/models`.
- Ciudad del clima y usuario de GitHub configurables.
- Proveedor de voz configurable (modelo STT e idioma).

### Automatizaciones

- **Modo Reunión:** pausa la música 5 minutos antes de un evento.
- **Alerta de sistema:** si CPU o GPU superan el 90 % de forma sostenida, la barra resalta el módulo, avisa y vuelve al frente.

## Instalación

1. Descarga el instalador (`Barra_0.1.0_x64-setup.exe`) desde **[Releases](https://github.com/70ngas/Barra/releases/latest)**.
2. Ejecútalo: se instala para el usuario actual, sin necesidad de administrador.
3. El asistente te permite **elegir los módulos** antes de terminar.
4. Abre Barra desde el menú Inicio o el acceso directo del escritorio.

Requiere **Windows 10/11** y WebView2 (incluido o instalado automáticamente).

## Compilar desde el código

Necesitas **Node.js**, **Rust stable** y **Visual Studio Build Tools** con el workload de C++.

```powershell
npm install
npm run tauri dev      # desarrollo
npm run tauri build    # genera el instalador NSIS
```

El instalador queda en `src-tauri\target\release\bundle\nsis\`.

> Si tu antivirus bloquea los ejecutables generados, añade la carpeta `src-tauri\target` a las exclusiones.

## Privacidad

- Sin cuenta, servidor propio ni telemetría.
- La configuración de IA y calendario se guarda en `%APPDATA%\barra`.
- La clave API y la URL iCal **no están en este repositorio**.
- Cada módulo habla directamente con su servicio; el clima y los eventos son de solo lectura.

## Estructura

- `src/` — interfaz React, hooks y estilos.
- `src-tauri/src/` — comandos Rust (sistema, multimedia, voz, calendario, apps).
- `src-tauri/nsis/` — plantilla, textos en español e imágenes del instalador.
- `docs/assets/` — logo y capturas usadas en este README.

## ¿Te resulta útil?

Una ⭐ en el repositorio ayuda a que más personas descubran Barra:

[![Star en GitHub](https://img.shields.io/github/stars/70ngas/Barra?style=social)](https://github.com/70ngas/Barra/stargazers)

## Estado

La interfaz está en **español**. La internacionalización está prevista para una fase posterior.

## Contribuir
¿Tienes una idea o encontraste un error? Abre un [issue](https://github.com/70ngas/Barra/issues) o envía un pull request. Toda ayuda es bienvenida.
