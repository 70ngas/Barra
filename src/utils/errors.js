/**
 * Traduce al inglés los errores que llegan del backend (Rust, sistema, plugins).
 * Los mensajes conocidos se traducen; el resto cae en un texto genérico para no
 * mostrar nunca un error en otro idioma cuando la interfaz está en inglés.
 */

const EXACT = {
  'Falta la clave de la API': 'API key missing',
  'Guarda primero la clave y la URL base': 'Save the API key and base URL first',
  'Falta la clave o la URL base': 'API key or base URL missing',
  'Falta la URL base': 'Base URL missing',
  'Falta la URL base de la API': 'API base URL missing',
  'Falta la URL base de la API de voz': 'Voice API base URL missing',
  'Solo disponible en Windows': 'Only available on Windows',
  'Acción multimedia desconocida': 'Unknown media action',
  'Faltan Client ID o Client Secret': 'Client ID or Client Secret missing',
  'No se pudo abrir el navegador': 'Could not open the browser',
  'Conecta Google Calendar primero': 'Connect Google Calendar first',
  'Falta la clave o la URL base de la API de voz': 'Voice API key or base URL missing',
  'Falta el modelo de transcripción de voz': 'Voice transcription model missing',
  'Falta elegir un modelo de chat': 'Chat model not selected',
  'No se pudo generar la voz': 'Could not generate the voice',
  'Falta la voz de Wen': "Wen's voice is not configured",
  'Audio vacío': 'Empty audio',
  'Audio demasiado corto': 'Audio too short',
  'El modelo local no está descargado': 'Local model is not downloaded',
  'Respuesta inesperada del modelo': 'Unexpected response from the model',
  'La API bloqueó la transcripción (Cloudflare 1010). Prueba con otro proveedor o usa el dictado del navegador.':
    'The API blocked transcription (Cloudflare 1010). Try another provider or use browser dictation.'
};

const PATTERNS = [
  [/^API devolvió (\d+): ([\s\S]+)$/, m => `API returned ${m[1]}: ${m[2]}`],
  [/^API devolvió (\d+)$/, m => `API returned ${m[1]}`],
  [/^API (\d+): ([\s\S]+)$/, m => `API ${m[1]}: ${m[2]}`],
  [/^El modelo de voz '([^']*)' no existe en ([\s\S]+)$/, m => `Voice model '${m[1]}' does not exist at ${m[2]}`],
  [/^Google: ([\s\S]+)$/, m => `Google: ${m[1]}`],
  [/^Google (\d+): ([\s\S]+)$/, m => `Google ${m[1]}: ${m[2]}`],
  [/^HTTP (\d+)$/, m => `HTTP ${m[1]}`]
];

export function localizeError(message, lang = 'es') {
  const raw = String(message ?? '').trim();
  if (lang !== 'en' || !raw) return raw;
  if (EXACT[raw]) return EXACT[raw];
  for (const [pattern, build] of PATTERNS) {
    const match = raw.match(pattern);
    if (match) return build(match);
  }
  return 'Unexpected error. Check the settings and try again.';
}
