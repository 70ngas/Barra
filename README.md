![Barra](docs/assets/logo-header.png)

**Un dock flotante para Windows 10/11 que convive con tu barra de tareas y pone lo que consultas a diario en el borde de la pantalla.**

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white), ![Tauri](https://img.shields.io/badge/Tauri-2.12-24C8DB?logo=tauri&logoColor=white), ![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white), ![Rust](https://img.shields.io/badge/Rust-stable-DEA584?logo=rust&logoColor=white), [![Stars](https://img.shields.io/github/stars/70ngas/Barra?style=social)](https://github.com/70ngas/Barra/stargazers) ![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

Descarga el instalador (`Barra_0.6.12_x64-setup.exe`) desde [Releases](https://github.com/70ngas/Barra/releases).

![Vista de Barra con sus módulos](docs/assets/hero.png)

## English

Barra is a floating dock for Windows 10/11 that lives alongside your taskbar and puts what you check every day at the edge of your screen: Wen, its AI assistant with an animated 3D portrait, voice dictation, music controls, system stats, calendar, tasks, notes, full weather and more. Interface in Spanish and English, and Wen works in both. No account, no telemetry — everything runs locally.
It updates itself: when a new release is out, an arrow appears in the bar and a button in Settings → Updates.

Download the installer (`Barra_0.6.12_x64-setup.exe`) from [Releases](https://github.com/70ngas/Barra/releases).

## ¿Qué es?

Barra es una aplicación de escritorio que coloca una **barra inteligente** en el borde superior o inferior de la pantalla. No modifica Windows ni sustituye la barra de tareas: puedes seguir usándola con normalidad y mover la barra donde quieras arrastrando el tirador.

Los módulos muestran información **en vivo** y se pueden añadir, quitar y reordenar desde el botón `+`, arrastrando y soltando o con Ctrl+←/→.

Su asistente, **Wen**, tiene un retrato 3D animado en el dock y en su panel —parpadea, mira al pensar, articula al hablar y se inclina atenta cuando le hablas—, memoria local de lo que le pides recordar, y responde por voz y por chat en español e inglés.
![Wen in action](docs/assets/wen-demo-en.gif)
Wen in action: she listens, reminds you and keeps you on track — at the edge of your screen.

## Novedades en la 0.6.12

- **Wen estrena retrato 3D:** un retrato por estado —reposo, escuchando, pensando, hablando y error— con movimiento natural: parpadeo irregular, mirada que se mueve al pensar, boca que articula al hablar, respiración en reposo y el aura reaccionando al nivel real del micrófono. Respeta «reducir movimiento» de Windows.
- **Clima completo y consultado:** Wen da temperatura, estado, máxima, mínima, humedad, viento y probabilidad de lluvia de cualquier ciudad, y en preguntas de clima consulta siempre los datos en vivo en vez de contestar de memoria.
- **Wen sabe presentarse:** tiene identidad propia en su prompt —«Soy Wen, la asistente de Barra»—, en español e inglés, y no te llama por un nombre inventado si no lo sabe.
- **Paridad español/inglés:** prompt, herramientas y contexto de módulos van en el idioma de la interfaz.
- **Wen es el indicador de estado:** su burbuja acompaña todo el ciclo de voz —escucha inclinada hacia ti con el aura reaccionando al nivel real del micrófono, piensa con la mirada al lado y los puntos suspensivos, y habla hasta terminar la frase—. Adiós a los textos flotantes «Escuchando…» y «Hablando…»; si algo falla, lo dice ella en su burbuja. Puedes interrumpirla con el micrófono o con Esc.
- **Su cara en el botón de voz:** la miniatura de Wen sustituye al icono del micrófono.
- **Respuestas más naturales:** cuenta los datos de los módulos con sus palabras («hace 2 horas», «mañana a las 10», «2 grados»), saluda cuando la saludas —también por su nombre— y suena menos seca.
- **La barra ya no se sale de pantalla:** con muchos módulos pasa sola a iconos, se puede desplazar con la rueda y el selector de módulos se abre a tamaño completo.
- **Ajustes ordenados en secciones** y paneles que se enrollan al cerrar, sin el cierre en dos tiempos.

## Novedades en la 0.6.11

- **Wen lee mejor el contexto:** el contexto de módulos va ahora en el prompt de sistema (con modelos pequeños, pegado a tu mensaje se leía mal), el historial se limpia de bloques de contexto viejos y la primera línea de cada lista es el dato más reciente.

## Novedades en la 0.6.10

- **GitHub al día:** el módulo ya lee los pushes de hoy (el feed de eventos de GitHub llega con días de retraso), refresca cada 5 minutos, conserva lo anterior si una consulta falla y el panel muestra hora además de fecha.

## Novedades en la 0.6.9

- **Wen con datos reales:** ahora recibe en cada mensaje el contexto de los módulos — actividad de GitHub, Pomodoro, cuotas de IA, próximos eventos incluidos los de iCal y el clima completo (máxima/mínima, humedad, viento, lluvia) — y ya no se inventa repositorios ni se queda solo con la temperatura.

## Novedades en la 0.6.8

- **Instalador:** la selección de módulos del instalador ahora llega a la barra al terminar la instalación, sin tener que elegirlos otra vez; la pantalla de módulos usa los mismos nombres y orden que la app.

## Novedades en la 0.6.7

- **Eventos más claro:** el panel queda ordenado con solo el desplegable Tipo; la hora va dentro del desplegable de fecha y hora, el panel ya no recorta el calendario abierto y las tareas ya no aparecen duplicadas en Eventos.
- **Wen:** renombrar una tarea llamada «cita» ya no busca solo en eventos.

## Novedades en la 0.6.6

- **Voz arreglada en más procesadores:** la transcripción local con Whisper ya no cierra la app en procesadores sin AVX-512 (como los Ryzen anteriores a la serie 7000). La compilación ya no usa esas instrucciones.

## Novedades en la 0.6.5

- **Voz y escucha más fiables:** separa automáticamente los modelos de texto y de voz de la API configurada, corrige el envío de audio WAV y el fin de grabación al usar el micrófono (`Alt+M`), y permite transcripción local con Whisper (`tiny`, `base`, `small`).
- **Voz de Wen restaurada:** `edge-tts` como voz principal con selector, prueba en Ajustes y respaldo local del navegador y Windows (`System.Speech`).


## Novedades en la 0.6.4
- **Sistema más claro:** los controles rápidos ahora son pares exclusivos (siempre visible/auto-ocultar y alertas/no molestar) y se retira el tiempo de pantalla por aplicación.
- **Interfaz totalmente bilingüe:** todos los textos visibles cambian con el idioma, incluidos los errores del sistema, los campos de fecha y hora y los enlaces que lee Wen.
- **Barra más discreta:** la ventana se ajusta a su contenido y deja pasar los clics al escritorio, así no tapa iconos ni accesos directos.

## Correcciones en la 0.6.2 y 0.6.3

- **Sin parpadeo de consola:** al abrir aplicaciones y al conectar el calendario ya no aparece la ventana de consola.
- **Wen sin consola visible:** cuando Wen habla ya no se muestran las consolas de Python ni de PowerShell.

## Novedades en la 0.6.1

- **Actualizaciones automáticas:** cuando hay una versión nueva en GitHub, aparece una flecha en la barra y un botón en **Ajustes → Actualizaciones**. Se instala encima sin perder la configuración.

## Novedades en la 0.5.2

- **Agenda unificada:** eventos locales e iCal, tareas con fecha, renovaciones, pagos y renovación de la cuota de IA, en un solo sitio.
- **Avisos más listos:** recordatorios una hora antes de eventos y tareas, aviso de lluvia ligado a eventos y horas de silencio con avisos en cola.
- **Wen más fiable:** reconoce citas con fecha y hora, respeta que iCal es de solo lectura y ya no afirma que agendó algo sin guardarlo. Puede añadir tareas y notas.
- **Interfaz y accesibilidad:** tema «Según Windows» y alto contraste, controles rápidos en Sistema y registro de tiempo de pantalla por aplicación.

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

1. Descarga el instalador (`Barra_0.6.12_x64-setup.exe`) desde **[Releases](https://github.com/70ngas/Barra/releases/latest)**.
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

## ¿Te resulta útil?

Una ⭐ en el repositorio ayuda a que más personas descubran Barra: [![Star en GitHub](https://img.shields.io/github/stars/70ngas/Barra?style=social)](https://github.com/70ngas/Barra/stargazers)

## Estado

La interfaz está en **español e inglés**. Wen responde en inglés cuando la interfaz está en English.

## Contribuir

¿Tienes una idea o encontraste un error? Abre un [issue](https://github.com/70ngas/Barra/issues) o envía un pull request. Toda ayuda es bienvenida.
