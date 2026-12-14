import React, { useEffect, useRef, useState } from 'react';
import { getMicLevel, getVoiceLevel } from '../utils/helpers.js';
import { WEN_IMAGENES } from '../assets/wenImagenes.js';

export const WEN_STATES = ['reposo', 'escuchando', 'pensando', 'hablando', 'error'];

const VOICE_LABELS = {
  es: {
    reposo: 'Wen en reposo',
    escuchando: 'Wen escuchando',
    pensando: 'Wen pensando',
    hablando: 'Wen hablando',
    error: 'Wen tiene un problema'
  },
  en: {
    reposo: 'Wen idle',
    escuchando: 'Wen listening',
    pensando: 'Wen thinking',
    hablando: 'Wen speaking',
    error: 'Wen has a problem'
  }
};

const isState = v => WEN_STATES.includes(v);

/**
 * Retrato 3D de Wen. Recibe `estado` (reposo | escuchando | pensando |
 * hablando | error) y `lang`. Cada estado es su propio retrato y se cruzan
 * con un fundido; fotogramas extra le dan vida (parpadeo, mirada que se
 * mueve al pensar, boca que articula al hablar) y el aura, las ondas y los
 * puntos van en una capa SVG por encima, sin tocar la lógica de voz.
 */
export default function WenAvatar({ size = 72, estado = 'reposo', lang = 'es', label, mini = false }) {
  const safeState = isState(estado) ? estado : 'reposo';
  const text = label || (VOICE_LABELS[lang] || VOICE_LABELS.es)[safeState];
  const talking = safeState === 'hablando';
  const wrapRef = useRef(null);
  const [parpadeo, setParpadeo] = useState(false);
  const [alterno, setAlterno] = useState(false);
  const reduceMotion = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // Aura vivo al escuchar: el nivel real del micro lo infla. Media móvil con
  // ataque rápido al subir y caída lenta al bajar, con un respiro mínimo,
  // para que no tiemble ni se muera en silencio. Escribe la variable --nivel
  // y el CSS la consume; así no peleamos con la animación ni re-renderizamos.
  useEffect(() => {
    if (safeState !== 'escuchando') return;
    if (reduceMotion || !wrapRef.current) return;
    let raf = 0;
    let nivel = 0.12;
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(120, now - last);
      last = now;
      const objetivo = Math.min(1, getMicLevel() * 2.2); // ganancia: voz normal ~0,2-0,4
      const k = 1 - Math.exp(-dt / (objetivo > nivel ? 55 : 320));
      nivel += (objetivo - nivel) * k;
      wrapRef.current?.style.setProperty('--nivel', (0.12 + nivel * 0.88).toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      wrapRef.current?.style.setProperty('--nivel', '0.12');
    };
  }, [safeState]);

  // Parpadeo irregular, como el de una persona atenta. No parpadea al
  // pensar (ahí manda la mirada) ni en el error.
  useEffect(() => {
    if (reduceMotion || safeState === 'pensando' || safeState === 'error') return;
    let timer = 0;
    let inner = 0;
    const schedule = () => {
      timer = setTimeout(() => {
        setParpadeo(true);
        inner = setTimeout(() => { setParpadeo(false); schedule(); }, 130);
      }, 2400 + Math.random() * 2800);
    };
    schedule();
    return () => { clearTimeout(timer); clearTimeout(inner); setParpadeo(false); };
  }, [safeState, reduceMotion]);

  // Fotograma alterno: al pensar la mirada va y viene entre dos fotos para
  // no quedarse fija mirando abajo. Al hablar, la boca sigue el nivel
  // real de la voz (abierta cuando suena, casi cerrada en las pausas) y
  // el aura respira con el audio; si la ruta de voz no da nivel
  // (navegador o SAPI), se usa la cadencia irregular de respaldo.
  useEffect(() => {
    if (reduceMotion || (safeState !== 'pensando' && safeState !== 'hablando')) {
      setAlterno(false);
      return;
    }
    if (safeState === 'pensando') {
      let timer = 0;
      const tick = () => {
        setAlterno(v => !v);
        timer = setTimeout(tick, 1500);
      };
      timer = setTimeout(tick, 1500);
      return () => { clearTimeout(timer); setAlterno(false); };
    }
    let raf = 0;
    let nivel = 0;
    let bocaAbierta = false;
    let ultimoNivelReal = 0;
    let respaldoTimer = 0;
    const tick = now => {
      const objetivo = getVoiceLevel();
      if (objetivo > 0.02) ultimoNivelReal = now;
      nivel += (objetivo - nivel) * 0.45;
      wrapRef.current?.style.setProperty('--nivel', (0.12 + nivel * 0.88).toFixed(3));
      if (now - ultimoNivelReal < 600) {
        // Hay audio real: la boca manda el nivel, con histeresis.
        const abierta = bocaAbierta ? nivel > 0.06 : nivel > 0.14;
        if (abierta !== bocaAbierta) {
          bocaAbierta = abierta;
          setAlterno(abierta);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const respaldo = () => {
      if (performance.now() - ultimoNivelReal >= 600) {
        bocaAbierta = !bocaAbierta;
        setAlterno(bocaAbierta);
      }
      respaldoTimer = setTimeout(respaldo, 150 + Math.random() * 140);
    };
    respaldoTimer = setTimeout(respaldo, 220);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(respaldoTimer);
      wrapRef.current?.style.setProperty('--nivel', '0.12');
      setAlterno(false);
    };
  }, [safeState, reduceMotion]);

  const fotoActiva = parpadeo
    ? 'parpadeo'
    : safeState === 'pensando' && alterno
      ? 'pensando2'
      : safeState === 'hablando' && alterno
        ? 'hablando2'
        : safeState;

  return (
    <span
      ref={wrapRef}
      className={'wen-avatar estado-' + safeState + (talking ? ' talking' : '') + (mini ? ' mini' : '')}
      style={{ width: size, height: size }}
      role="img"
      aria-label={text}
      data-state={safeState}
    >
      <span className="wen-retrato" aria-hidden="true">
        {(mini ? ['reposo', 'parpadeo'] : Object.keys(WEN_IMAGENES)).map(estadoFoto => (
          <img
            key={estadoFoto}
            className={'wen-foto foto-' + estadoFoto + (estadoFoto === fotoActiva ? ' activa' : '')}
            src={WEN_IMAGENES[estadoFoto]}
            alt=""
            draggable={false}
          />
        ))}
      </span>
      {!mini && (
        <svg className="wen-capa" viewBox="0 0 120 120" aria-hidden="true">
          <circle className="wen-aura" cx="60" cy="58" r="55" />
          <g className="wen-ondas">
            <path className="wen-onda" d="M24 58 Q17 65 24 72" />
            <path className="wen-onda" d="M96 58 Q103 65 96 72" />
          </g>
          <circle className="wen-punto" cx="44" cy="13" r="2.4" />
          <circle className="wen-punto wen-punto-2" cx="60" cy="13" r="2.4" />
          <circle className="wen-punto wen-punto-3" cx="76" cy="13" r="2.4" />
        </svg>
      )}
    </span>
  );
}
