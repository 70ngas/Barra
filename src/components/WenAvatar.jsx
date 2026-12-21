import React, { useEffect, useRef, useState } from 'react';
import { getMicLevel, getVoiceLevel } from '../utils/helpers.js';
import { WEN_IMAGENES } from '../assets/wenImagenes.js';
import clipReposo from '../assets/wen/wen-reposo.webm';
import clipEscuchando from '../assets/wen/wen-escuchando.webm';
import clipPensando from '../assets/wen/wen-pensando.webm';
import clipHablando from '../assets/wen/wen-hablando.webm';

const WEN_CLIPS = { reposo: clipReposo, escuchando: clipEscuchando, pensando: clipPensando, hablando: clipHablando };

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

  // Solo reproduce el clip visible y descarga los demas tras el fundido
  // para no cargar la GPU con cuatro videos a la vez (PC modesto).
  const clipRefs = useRef({});
  useEffect(() => {
    Object.entries(clipRefs.current).forEach(([estadoClip, el]) => {
      if (!el) return;
      if (estadoClip === safeState) {
        if (!el.getAttribute('src')) { el.src = WEN_CLIPS[estadoClip]; }
        el.play().catch(() => {});
      } else if (!el.paused) { el.pause(); }
    });
    const t = setTimeout(() => {
      Object.entries(clipRefs.current).forEach(([estadoClip, el]) => {
        if (el && estadoClip !== safeState && el.getAttribute('src')) {
          el.removeAttribute('src'); el.load();
        }
      });
    }, 800);
    return () => clearTimeout(t);
  }, [safeState]);

  // Al cerrar la tarjeta, descarga todo.
  useEffect(() => () => {
    Object.values(clipRefs.current).forEach(el => {
      if (el) { el.pause(); el.removeAttribute('src'); el.load(); }
    });
  }, []);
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

  // Avatar por capas (tarjeta): fondo y cuerpo fijos en la base; solo la
  // capa de la cabeza se mueve, con pivote en el cuello. NUNCA se rota la
  // foto completa: el fondo debe quedarse quieto y el gesto verse en ella.
  // Pasos: reposo cambia de ladeo cada ~3,2 s; escuchando asiente cada
  // ~2,1 s; pensando balancea la cabeza; hablando cabecea con cada sílaba.
  useEffect(() => {
    if (mini || reduceMotion || !wrapRef.current) return;
    let raf = 0;
    let last = performance.now();
    let tilt = 0;
    let y = 0;
    let nextAt = last + 3200;
    let targetTilt = 0;
    let nodStart = -1e9;
    let beat = 0;
    let prevLevel = 0;
    let lastBeatAt = 0;
    let ultimoNivelReal = 0;
    const tick = now => {
      const dt = Math.min(120, Math.max(1, now - last));
      last = now;
      let wantTilt = 0;
      let wantY = 0;
      if (safeState === 'reposo') {
        if (now >= nextAt) {
          const quieto = Math.random() < 0.25;
          targetTilt = quieto ? 0 : (Math.random() * 3.2 - 1.6);
          nextAt = now + 3200 + Math.random() * 600;
        }
        wantTilt = targetTilt;
      } else if (safeState === 'escuchando') {
        const nivel = Math.min(1, getMicLevel() * 2.2);
        wantTilt = -0.5 - nivel * 1.1;
        wantY = nivel * 1.2;
        if (now >= nextAt) {
          nodStart = now;
          nextAt = now + 2100 + Math.random() * 500;
        }
        const fase = (now - nodStart) / 480;
        if (fase >= 0 && fase < 1) {
          const asentir = Math.sin(Math.PI * fase);
          wantY += asentir * 3;
          wantTilt += asentir * 1.2;
        }
      } else if (safeState === 'pensando') {
        wantTilt = Math.sin(now / 2300) * 2;
        wantY = Math.cos(now / 3100) * 0.8;
      } else if (safeState === 'hablando') {
        const level = getVoiceLevel();
        if (level > 0.03) ultimoNivelReal = now;
        if (level > 0.22 && prevLevel <= 0.22 && now - lastBeatAt > 170) {
          beat = 1;
          lastBeatAt = now;
        }
        prevLevel = level;
        if (now - ultimoNivelReal >= 600 && now - lastBeatAt > 340) {
          beat = Math.max(beat, 0.5);
          lastBeatAt = now;
        }
        beat *= Math.exp(-dt / 140);
        wantTilt = beat * 1.4 + Math.sin(now / 900) * 0.25;
        wantY = -beat * 1.8;
      }
      const k = 1 - Math.exp(-dt / 90);
      tilt += (wantTilt - tilt) * k;
      y += (wantY - y) * k;
      const el = wrapRef.current;
      if (el) {
        el.style.setProperty('--gest-tilt', tilt.toFixed(2) + 'deg');
        el.style.setProperty('--gest-y', y.toFixed(2) + 'px');
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      const el = wrapRef.current;
      if (el) {
        el.style.setProperty('--gest-tilt', '0deg');
        el.style.setProperty('--gest-y', '0px');
      }
    };
  }, [safeState, reduceMotion, mini]);

  const fotoActiva = parpadeo ? 'parpadeo' : safeState;
  const BASE_KEYS = ['base-reposo', 'base-escuchando', 'base-pensando', 'base-hablando', 'base-error'];
  const MINI_KEYS = ['reposo', 'escuchando', 'pensando', 'hablando', 'error', 'parpadeo'];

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
        {mini ? MINI_KEYS.map(estadoFoto => (
          <img
            key={estadoFoto}
            className={'wen-foto foto-' + estadoFoto + (estadoFoto === fotoActiva ? ' activa' : '')}
            src={WEN_IMAGENES[estadoFoto]}
            alt=""
            draggable={false}
          />
        )) : (<>
          {Object.entries(WEN_CLIPS).map(([estadoClip, src]) => (
            <video
              key={estadoClip}
              ref={el => { clipRefs.current[estadoClip] = el; }}
              className={'wen-foto wen-clip' + (estadoClip === safeState ? ' activa' : '')}
              src={src}
              loop
              muted
              playsInline
              preload="metadata"
            />
          ))}
          {safeState === 'error' && (
            <img
              className="wen-foto activa"
              src={WEN_IMAGENES['base-error'] || WEN_IMAGENES.error}
              alt=""
              draggable={false}
            />
          )}
        </>)}
      </span>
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
    </span>
  );
}
