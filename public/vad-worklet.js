// Voice Activity Detection Worklet
// Detecta presencia de voz en el audio PCM usando un enfoque simple de energía

const FRAME_SIZE = 1024;  // Tamaño de frame de audio
const OVERLAP = 512;      // Solapamiento entre frames
const ENERGY_THRESHOLD = 0.01;  // Umbral de energía para detectar voz
const ENERGY_HISTORY = 32;      // Número de frames para calcular promedio móvil

let energyHistory = [];
let speaking = false;
let speechStart = 0;

class VADProcessor extends AudioWorkletProcessor {
  process(inputs, outputs, parameters) {
    const input = inputs[0];

    if (input.length === 0) return true;

    const channelData = input[0];
    const frameLength = channelData.length;

    // Calcular energía del frame
    let sum = 0;
    for (let i = 0; i < frameLength; i++) {
      sum += channelData[i] * channelData[i];
    }
    const energy = sum / frameLength;

    // Mantener historial de energía
    energyHistory.push(energy);
    if (energyHistory.length > ENERGY_HISTORY) {
      energyHistory.shift();
    }

    // Calcular energía promedio móvil
    const avgEnergy = energyHistory.reduce((a, b) => a + b, 0) / energyHistory.length;

    // Detectar cambio de estado
    const wasSpeaking = speaking;
    const nowSpeaking = energy > ENERGY_THRESHOLD && energy > avgEnergy * 1.5;

    if (nowSpeaking && !wasSpeaking) {
      // Detectado inicio de voz
      speechStart = currentTime;
      speaking = true;
      this.port.postMessage({ type: 'speech_start', timestamp: speechStart });
    } else if (!nowSpeaking && wasSpeaking && (currentTime - speechStart) > 0.3) {
      // Detectado fin de voz (con mínimo de 300ms)
      const speechDuration = currentTime - speechStart;
      const speechEnd = currentTime;
      speaking = false;
      this.port.postMessage({
        type: 'speech_end',
        timestamp: speechEnd,
        duration: speechDuration,
        energy: energy,
        avgEnergy: avgEnergy
      });
    }

    return true;
  }
}

registerProcessor('vad-processor', VADProcessor);