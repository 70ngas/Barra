import React, { useEffect, useRef } from 'react';
import { getMicLevel } from '../utils/helpers.js';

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
 * Retrato de Wen. Recibe `estado` (reposo | escuchando | pensando | hablando |
 * error) y `lang`; los estados con animación lo dicen las clases `.wen-*`,
 * así el CSS controla el dibujo y no hay que tocar la lógica de voz.
 */
export default function WenAvatar({ size = 72, estado = 'reposo', lang = 'es', label, mini = false }) {
  const safeState = isState(estado) ? estado : 'reposo';
  const text = label || (VOICE_LABELS[lang] || VOICE_LABELS.es)[safeState];
  const talking = safeState === 'hablando';
  const auraRef = useRef(null);

  // Aura vivo al escuchar: el nivel real del micro lo infla. Media móvil con
  // ataque rápido al subir y caída lenta al bajar, con un respiro mínimo,
  // para que no tiemble ni se muera en silencio. Escribe la variable --nivel
  // y el CSS la consume; así no peleamos con la animación ni re-renderizamos.
  useEffect(() => {
    if (safeState !== 'escuchando') return;
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || !auraRef.current) return;
    let raf = 0;
    let nivel = 0.12;
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(120, now - last);
      last = now;
      const objetivo = Math.min(1, getMicLevel() * 2.2); // ganancia: voz normal ~0,2-0,4
      const k = 1 - Math.exp(-dt / (objetivo > nivel ? 55 : 320));
      nivel += (objetivo - nivel) * k;
      auraRef.current?.style.setProperty('--nivel', (0.12 + nivel * 0.88).toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      auraRef.current?.style.setProperty('--nivel', '0.12');
    };
  }, [safeState]);

  return (
    <svg
      className={'wen-avatar estado-' + safeState + (talking ? ' talking' : '') + (mini ? ' mini' : '')}
      width={size}
      height={size}
      viewBox={mini ? '26 14 68 68' : '0 0 120 120'}
      role="img"
      aria-label={text}
      data-state={safeState}
    >
      <circle ref={auraRef} className="wen-aura" cx="60" cy="58" r="52" />
      <path className="wen-cuerpo" d="M10 120 Q14 94 42 88 L78 88 Q106 94 110 120 Z" />
      <path className="wen-cuello" d="M50 78 L70 78 L70 94 Q60 100 50 94 Z" />
      <path className="wen-collar" d="M47 90 Q60 102 73 90" />
      <path className="wen-pelo" d="M28 58 Q24 18 60 16 Q96 18 92 58 Q98 72 92 88 Q86 82 86 66 L34 66 Q34 82 28 88 Q22 72 28 58 Z" />
      <ellipse className="wen-oreja" cx="30" cy="56" rx="4" ry="6" />
      <ellipse className="wen-oreja" cx="90" cy="56" rx="4" ry="6" />
      <ellipse className="wen-piel" cx="60" cy="54" rx="29" ry="33" />
      <path className="wen-pelo" d="M30 50 Q26 21 60 20 Q93 21 90 50 Q83 35 71 32 Q61 43 45 39 Q36 43 30 50 Z" />
      <path className="wen-luz" d="M34 33 Q46 23 62 24 Q75 24 83 31 Q70 27 60 29 Q46 28 34 33 Z" />
      <path className="wen-pelo" d="M29 48 Q23 64 31 82 Q35 70 34 54 Z" />
      <path className="wen-pelo" d="M89 40 Q105 35 105 55 Q105 72 94 80 Q99 60 90 52 Z" />
      <circle className="wen-lazo" cx="90" cy="46" r="3.4" />
      <g className="wen-cejas">
        <path className="wen-ceja" d="M41 42 Q48 38 55 41" />
        <path className="wen-ceja" d="M65 41 Q72 38 79 42" />
      </g>
      <g className="wen-ojo">
        <ellipse className="wen-sclera" cx="49" cy="52" rx="6" ry="5" />
        <circle className="wen-iris" cx="49" cy="52" r="3.1" />
        <circle className="wen-pupila" cx="49" cy="52" r="1.5" />
        <circle className="wen-brillo" cx="47.8" cy="50.7" r="1" />
        <circle className="wen-brillo wen-brillo-2" cx="50.4" cy="53.4" r=".55" />
      </g>
      <g className="wen-ojo">
        <ellipse className="wen-sclera" cx="71" cy="52" rx="6" ry="5" />
        <circle className="wen-iris" cx="71" cy="52" r="3.1" />
        <circle className="wen-pupila" cx="71" cy="52" r="1.5" />
        <circle className="wen-brillo" cx="69.8" cy="50.7" r="1" />
        <circle className="wen-brillo wen-brillo-2" cx="72.4" cy="53.4" r=".55" />
      </g>
      <circle className="wen-mejilla" cx="41" cy="64" r="4" />
      <circle className="wen-mejilla" cx="79" cy="64" r="4" />
      <path className="wen-nariz" d="M60 56 L59 62 Q60 63 62 62" />
      <g className="wen-ondas">
        <path className="wen-onda" d="M30 68 Q24 73 30 78" />
        <path className="wen-onda" d="M90 68 Q96 73 90 78" />
      </g>
      <ellipse className="wen-boca" cx="60" cy="73" rx="5" ry="3" />
      <rect className="wen-fondo" x="10" y="34" width="100" height="80" rx="18" />
      <circle className="wen-punto" cx="44" cy="46" r="2.2" />
      <circle className="wen-punto wen-punto-2" cx="60" cy="46" r="2.2" />
      <circle className="wen-punto wen-punto-3" cx="76" cy="46" r="2.2" />
      <g className="wen-lazos">
        <path className="wen-lazo-arco" d="M18 60 Q12 66 18 72" />
        <path className="wen-lazo-arco" d="M102 60 Q108 66 102 72" />
      </g>
    </svg>
  );
}
