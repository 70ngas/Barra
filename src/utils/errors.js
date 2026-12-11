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

/**
 * Frase corta y en el idioma de la barra para leer en voz alta cuando falla la API.
 * Nunca lee el error crudo (suele venir en inglés) ni códigos HTTP.
 */
export function spokenApiError(message, lang = 'es') {
  const raw = String(message ?? '').toLowerCase();
  const en = lang === 'en';
  if (/timed out|tiempo de espera|timeout/.test(raw)) {
    return en
      ? 'The AI took too long to answer. Try again, or choose a faster model in Settings.'
      : 'La IA tardó demasiado en responder. Prueba otra vez o elige un modelo más rápido en Ajustes.';
  }
  if (/401|403|401\)|403\)|clave|api key|unauthor|forbidden|invalid key/.test(raw)) {
    return en
      ? 'I could not connect. Check the API key in Settings, then try again.'
      : 'No pude conectar. Revisa la clave de la API en Ajustes y vuelve a intentarlo.';
  }
  if (/404|model|modelo|not found|no existe|does not exist/.test(raw)) {
    return en
      ? 'I could not connect. The chosen model may not exist; choose another one in Settings.'
      : 'No pude conectar. Puede que el modelo elegido no exista; elige otro en Ajustes.';
  }
  if (/429|cuota|quota|rate limit|limit|insufficient|crédito|credit|balance/.test(raw)) {
    return en
      ? 'I could not connect. Check your API balance or quota, or choose another model.'
      : 'No pude conectar. Revisa el saldo o la cuota de tu API, o elige otro modelo.';
  }
  return en
    ? 'I could not connect. Check the API settings or choose another model.'
    : 'No pude conectar. Revisa la configuración de la API o elige otro modelo.';
}
