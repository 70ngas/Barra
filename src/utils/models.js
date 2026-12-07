/**
 * La API compatible con OpenAI solo devuelve ids de modelo, sin capacidades.
 * Para separar los de voz de los de chat se mira el nombre; el campo manual
 * de Ajustes cubre cualquier modelo con un nombre inesperado.
 */

const VOICE_MODEL = /(whisper|transcri|speech|audio|voice|\btts\b|\basr\b|parakeet|canary)/i;

export const isVoiceModel = name => VOICE_MODEL.test(String(name || ''));

export const voiceModelsOnly = list =>
  (Array.isArray(list) ? list : []).filter(isVoiceModel);

export const chatModelsOnly = list =>
  (Array.isArray(list) ? list : []).filter(m => !isVoiceModel(m));
