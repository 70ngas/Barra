# Historial de cambios

Todas las novedades de Barra, de la versión más reciente a la más antigua. Cada versión se publica también en [Releases](https://github.com/70ngas/Barra/releases), con su instalador.

## Novedades en la 0.6.15

- **Wen realista y animada:** nuevo retrato fotorealista de medio cuerpo con clips en bucle por estado —En línea, Escuchando, Trabajando y Respondiendo— que se funden sin corte y con el mismo fondo.
- **Tarjeta de llamada:** clic en Wen en la barra abre su tarjeta grande con foto, estado en vivo y botones de micrófono, escribir y colgar; abrir cualquier panel la cierra.
- **Wen actúa en tu PC:** hace clic por nombre, escribe, pulsa teclas, crea, abre, modifica y lee archivos del Escritorio, trae ventanas al frente, las cierra y lee la pantalla.
- **Acciones seguras:** borrar va a la papelera, los clics destructivos piden confirmación y ante nombres ambiguos no pulsa nada.
- **Sin razonamiento en voz alta:** el pensamiento interno de cualquier modelo nunca se dice ni se muestra.
- **Ajustes ya no se cierra al seleccionar** la API o la URL y soltar el ratón fuera.

## Novedades en la 0.6.14

- **Pensada para un PC modesto:** Whisper transcribe con 4 hilos como máximo y Barra solo consulta los módulos que están a la vista en la barra —clima, GitHub, cuotas, calendario, sistema y música dejan de trabajar en segundo plano si no los usas—.
- **La memoria de Whisper vuelve a Windows:** tras transcribir, el proceso principal queda en unos 8 MB en vez de retener cientos.
- **Wen abre enlaces:** si le pides tu repositorio, lo abre en tu navegador por defecto, y confirma lo que hizo sin contradecirse después.
- **Cómo te llama Wen:** campo opcional en Ajustes para que te llame por tu nombre; vacío, no usa ninguno.
- **Respuestas limpias:** se filtran caracteres invisibles y puntuación repetida que algunos modelos gratuitos cuelan en sus respuestas.

## Novedades en la 0.6.13

- **Wen responde mucho antes:** ya no carga las ~20 herramientas en cada mensaje —solo las que tu petición necesita—, el modelo se calienta al pulsar el micrófono y se mantiene despierto media hora. Un saludo pasó de unos 20 segundos a la mitad.
- **Habla frase a frase:** en vez de sintetizar la respuesta entera antes de sonar, Wen dice la primera frase mientras prepara la siguiente, así empieza a hablar antes en respuestas largas.
- **Boca y aura con su voz real:** al hablar, la boca se abre cuando suena su voz y se cierra en las pausas, el retrato se acerca con el volumen y las ondas brillan con ella. Las preguntas suben un poco el tono y las exclamaciones aceleran apenas.
- **Sin mezclar idiomas:** la instrucción de idioma cubre todas las frases de la respuesta, en español e inglés.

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
