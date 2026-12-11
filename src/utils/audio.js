/** Captura PCM f32 mono a 16 kHz desde el micrófono, listo para Whisper local o API.
 *  Incluye Voice Activity Detection (VAD) y soporte para streaming.
 */

const TARGET_RATE = 16000;

// ────────────────────────────────────────────────────────────────────────────────
// UTILIDADES DE AUDIO
// ────────────────────────────────────────────────────────────────────────────────

function resampleTo16k(pcm, sourceRate) {
  if (!sourceRate || sourceRate === TARGET_RATE || pcm.length === 0) return pcm;
  const ratio = sourceRate / TARGET_RATE;
  const outLength = Math.max(1, Math.round(pcm.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = pcm[idx] ?? 0;
    const b = pcm[Math.min(idx + 1, pcm.length - 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

// ────────────────────────────────────────────────────────────────────────────────
// CAPTURA DIRECTA (sin VAD) - para uso actual
// ────────────────────────────────────────────────────────────────────────────────

export async function startPcmCapture() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let ctx;
  try {
    ctx = new Ctx({ sampleRate: TARGET_RATE });
  } catch {
    ctx = new Ctx();
  }
  await ctx.resume();
  const actualRate = ctx.sampleRate || TARGET_RATE;
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  processor.onaudioprocess = e => {
    const data = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
  };
  const sink = ctx.createGain();
  sink.gain.value = 0;
  source.connect(processor);
  processor.connect(sink);
  sink.connect(ctx.destination);
  return {
    stream,
    processor,
    stop() {
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      sink.disconnect();
      stream.getTracks().forEach(t => t.stop());
      ctx.close().catch(() => {});
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const raw = new Float32Array(total);
      let offset = 0;
      for (const c of chunks) { raw.set(c, offset); offset += c.length; }
      return resampleTo16k(raw, actualRate);
    }
  };
}

// ────────────────────────────────────────────────────────────────────────────────
// CAPTURA CON VAD - para transcripción en tiempo real con interrupción
// Usa detección de energía simple que funciona en todos los navegadores
// ────────────────────────────────────────────────────────────────────────────────

const VAD_ENERGY_THRESHOLD = 0.02;  // Umbral para detectar voz (más estable)
const VAD_SILENCE_TIMEOUT = 1000;   // ms de silencio para considerar fin de frase (más generoso)

export async function startPcmCaptureWithVAD(config = {}) {
  const {
    onSpeechStart = () => {},
    onSpeechEnd = () => {},
  } = config;

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx({ sampleRate: TARGET_RATE });
  await ctx.resume();

  // Intentar cargar el worklet (pero no depender de él)
  let workletOk = false;
  try {
    await ctx.audioWorklet.addModule('./vad-worklet.js');
    workletOk = true;
    console.log('VAD worklet disponible (fallback activo por limitaciones)');
  } catch (e) {
    console.log('VAD worklet no disponible, usando detección de energía');
  }

  const source = ctx.createMediaStreamSource(stream);

  // Siempre usamos la detección por energía - funciona en todos los navegadores
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let speechStartTime = 0;
  let speechStartSample = 0;
  let silenceTimer = null;
  let isSpeaking = false;
  let sampleCounter = 0;

  processor.onaudioprocess = e => {
    const data = e.inputBuffer.getChannelData(0);
    sampleCounter += data.length;

    // Calcular energía del frame
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      sum += data[i] * data[i];
    }
    const energy = sum / data.length;
    const hasEnergy = energy > VAD_ENERGY_THRESHOLD;

    if (hasEnergy && !isSpeaking) {
      // Detectado inicio de voz - reiniciar todo
      isSpeaking = true;
      speechStartTime = performance.now();
      speechStartSample = sampleCounter;
      clearTimeout(silenceTimer);
      chunks.length = 0;  // Reiniciar grabación
      console.log('[VAD] Speech START');
    }

    if (isSpeaking) {
      // Acumulamos audio mientras hablamos
      chunks.push(new Float32Array(data));

      if (!hasEnergy) {
        // Silencio detectado - empezar timer
        clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          if (isSpeaking) {
            isSpeaking = false;
            clearTimeout(silenceTimer);

            // Construir audio final
            const total = chunks.reduce((n, c) => n + c.length, 0);
            const raw = new Float32Array(total);
            let offset = 0;
            for (const c of chunks) {
              raw.set(c, offset);
              offset += c.length;
            }

            const duration = (sampleCounter - speechStartSample) / ctx.sampleRate;

            console.log('[VAD] Speech END', { duration: duration.toFixed(2), samples: total });

            onSpeechEnd({
              audio: raw,
              duration: duration,
              timestamp: speechStartTime
            });

            chunks.length = 0;
          }
        }, VAD_SILENCE_TIMEOUT);
      }
    }
  };

  const sink = ctx.createGain();
  sink.gain.value = 0;
  source.connect(processor);
  processor.connect(sink);
  sink.connect(ctx.destination);

  // Timeout máximo de seguridad (parada de emergencia)
  let maxTimeout = setTimeout(() => {
    if (isSpeaking && chunks.length > 0) {
      console.log('[VAD] Max timeout - forcing end');
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const raw = new Float32Array(total);
      let offset = 0;
      for (const c of chunks) {
        raw.set(c, offset);
        offset += c.length;
      }
      onSpeechEnd({
        audio: raw,
        duration: chunks.reduce((s, c) => s + c.length / ctx.sampleRate, 0),
        timestamp: speechStartTime
      });
      chunks.length = 0;
      isSpeaking = false;
    }
  }, 15000);  // 15 segundos máximo

  return {
    stream,
    processor,
    stop() {
      clearTimeout(maxTimeout);
      clearTimeout(silenceTimer);
      if (isSpeaking && chunks.length > 0) {
        console.log('[VAD] Manual stop');
        const total = chunks.reduce((n, c) => n + c.length, 0);
        const raw = new Float32Array(total);
        let offset = 0;
        for (const c of chunks) {
          raw.set(c, offset);
          offset += c.length;
        }
        onSpeechEnd({
          audio: raw,
          duration: chunks.reduce((s, c) => s + c.length / ctx.sampleRate, 0),
          timestamp: speechStartTime
        });
        chunks.length = 0;
      }
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      sink.disconnect();
      stream.getTracks().forEach(t => t.stop());
      ctx.close().catch(() => {});
    }
  };
}

// ────────────────────────────────────────────────────────────────────────────────
// CONVERSIÓN PCM
// ────────────────────────────────────────────────────────────────────────────────

export function pcmToBase64(pcm) {
  const bytes = new Uint8Array(pcm.length * 4);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < pcm.length; i++) view.setFloat32(i * 4, pcm[i], true);
  return bytesToBase64(bytes);
}

export function pcmToWavBase64(pcm, sampleRate = TARGET_RATE) {
  const dataLen = pcm.length * 2;
  const bytes = new Uint8Array(44 + dataLen);
  const view = new DataView(bytes.buffer);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) bytes[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);       // subchunk1 size (PCM)
  view.setUint16(20, 1, true);        // PCM format
  view.setUint16(22, 1, true);        // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);        // block align
  view.setUint16(34, 16, true);       // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  for (let i = 0; i < pcm.length; i++) {
    const clamped = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 32768 : clamped * 32767, true);
  }
  return bytesToBase64(bytes);
}