import React, { useEffect, useRef, useState } from 'react';
import { getMicLevel } from '../utils/helpers.js';

/**
 * Cara de Wen. Reacciona al estado (idle, thinking, talking, happy, listening,
 * alert), mira al cursor, parpadea y mueve la boca con el nivel del micrófono
 * mientras escucha. A partir de 40 px se dibuja con detalle.
 */
export default function AssistantFace({ mood = 'idle', size = 22 }) {
  const svgRef = useRef(null);
  const irisL = useRef(null);
  const irisR = useRef(null);
  const mouthRef = useRef(null);
  const gaze = useRef({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);

  const detailed = size >= 40;
  const tilt = mood === 'thinking' ? -5 : mood === 'listening' ? 4 : mood === 'talking' ? 2 : mood === 'happy' ? -2 : 0;

  // Parpadeo irregular, con doble parpadeo ocasional.
  useEffect(() => {
    let timer = 0;
    let inner = 0;
    const schedule = () => {
      timer = setTimeout(() => {
        setBlink(true);
        inner = setTimeout(() => {
          setBlink(false);
          if (Math.random() < 0.16) {
            inner = setTimeout(() => {
              setBlink(true);
              inner = setTimeout(() => setBlink(false), 90);
            }, 170);
          }
          schedule();
        }, 110);
      }, 2200 + Math.random() * 3600);
    };
    schedule();
    return () => { clearTimeout(timer); clearTimeout(inner); };
  }, []);

  // La mirada sigue al cursor, con caída suave hacia el centro.
  useEffect(() => {
    const onMove = e => {
      const el = svgRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, dist / 180);
      gaze.current = { x: (dx / dist) * 2.6 * reach, y: (dy / dist) * 1.9 * reach };
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // Sacadas en reposo + boca sincronizada con el micrófono (rAF, sin re-render).
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let nextSaccade = 0;
    let sx = 0;
    let sy = 0;
    let tx = 0;
    let ty = 0;
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const setGaze = (x, y) => {
      const t = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
      if (irisL.current) irisL.current.style.transform = t;
      if (irisR.current) irisR.current.style.transform = t;
    };

    const loop = t => {
      if (!last) last = t;
      const dt = Math.min(64, t - last);
      last = t;

      if (t > nextSaccade) {
        nextSaccade = t + 1500 + Math.random() * 2600;
        const amp = mood === 'thinking' ? 1.4 : 2.8;
        sx = (Math.random() - 0.5) * amp;
        sy = (Math.random() - 0.5) * 1.8;
      }

      const bias = mood === 'thinking' ? { x: 1.1, y: -1 } : { x: 0, y: 0 };
      const wantX = gaze.current.x + bias.x + sx * 0.4;
      const wantY = gaze.current.y + bias.y + sy * 0.4;
      const k = 1 - Math.pow(0.0006, dt / 1000);
      tx += (wantX - tx) * k;
      ty += (wantY - ty) * k;
      setGaze(tx, ty);

      if (mouthRef.current && (mood === 'listening' || mood === 'talking')) {
        if (reduceMotion) {
          mouthRef.current.setAttribute('ry', '1.6');
          mouthRef.current.setAttribute('rx', '3');
        } else if (mood === 'listening') {
          const level = getMicLevel();
          const wave = 0.5 + Math.sin(t / 130) * 0.35;
          const v = level > 0.03 ? level : wave;
          mouthRef.current.setAttribute('ry', (1.2 + v * 3.4).toFixed(2));
        } else {
          const secs = t / 1000;
          const beat = 0.5 + 0.5 * Math.sin(secs * 15);
          const cadence = 0.5 + 0.5 * Math.sin(secs * 6.3);
          const v = 0.2 + beat * 0.5 + cadence * 0.3;
          mouthRef.current.setAttribute('ry', (1.1 + v * 3.2).toFixed(2));
          mouthRef.current.setAttribute('rx', (2.9 + v * 0.5).toFixed(2));
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mood]);

  const brow = mood === 'happy'
    ? { l: 'M8.9 9.3 Q11.2 7.6 13.6 9.1', r: 'M18.4 9.1 Q20.8 7.6 23.1 9.3' }
    : mood === 'thinking'
      ? { l: 'M8.9 8.5 L13.6 8.1', r: 'M18.4 9.7 L23.1 10.3' }
      : mood === 'alert'
        ? { l: 'M8.9 10 L13.6 8.4', r: 'M18.4 8.4 L23.1 10' }
        : mood === 'talking'
          ? { l: 'M8.9 8.8 Q11.2 7.2 13.6 8.6', r: 'M18.4 8.6 Q20.8 7.2 23.1 8.8' }
          : mood === 'listening'
            ? { l: 'M8.9 8.9 Q11.2 7.4 13.6 8.7', r: 'M18.4 8.7 Q20.8 7.4 23.1 8.9' }
            : { l: 'M8.9 9.4 Q11.2 8.3 13.6 9.2', r: 'M18.4 9.2 Q20.8 8.3 23.1 9.4' };

  const eye = (cx, ref) => (
    <g className={'face-eye' + (blink ? ' blink' : '')}>
      {detailed ? (
        <>
          <ellipse className="face-sclera" cx={cx} cy="14.2" rx="4" ry="3.6" />
          <g className="face-iris" ref={ref}>
            <circle className="face-iris-color" cx={cx} cy="14.2" r="2.15" />
            <circle className="face-pupil" cx={cx} cy="14.2" r="0.95" />
            <circle className="face-glint" cx={cx - 0.65} cy="13.5" r="0.5" />
            <circle className="face-glint face-glint-2" cx={cx + 0.75} cy="15" r="0.26" />
          </g>
          <path className="face-lid" d={`M${cx - 3.6} 13.1 Q${cx} 10.5 ${cx + 3.6} 13.1`} />
        </>
      ) : (
        <g className="face-iris" ref={ref}>
          <ellipse className="face-iris-color" cx={cx} cy="14.2" rx="3.2" ry="3.2" />
        </g>
      )}
    </g>
  );

  return (
    <svg ref={svgRef} className={'face mood-' + mood} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle className="face-aura" cx="16" cy="16" r="15.4" />
      <circle className="face-bg" cx="16" cy="16" r="15" />
      <g className="face-breathe">
        <g className="face-tilt" style={{ transform: `rotate(${tilt}deg)` }}>
          {detailed && <circle className="face-sheen" cx="12.4" cy="11.8" r="10" />}
          {detailed && (
            <>
              <path className="face-brow" d={brow.l} />
              <path className="face-brow" d={brow.r} />
            </>
          )}
          {eye(11.6, irisL)}
          {eye(20.4, irisR)}
          {detailed && (mood === 'talking' || mood === 'happy') && (
            <g className="face-cheeks" aria-hidden="true">
              <circle className="face-cheek" cx="8.4" cy="19.4" r="1.9" />
              <circle className="face-cheek" cx="23.6" cy="19.4" r="1.9" />
            </g>
          )}
          {detailed && mood === 'talking' && (
            <g className="face-waves" aria-hidden="true">
              <path className="face-wave" d="M7.2 20.6 Q4.6 23 7.2 25.4" />
              <path className="face-wave face-wave-2" d="M24.8 20.6 Q27.4 23 24.8 25.4" />
            </g>
          )}
          {mood === 'talking' || mood === 'listening' ? (
            <ellipse ref={mouthRef} className="face-mouth-open" cx="16" cy="23" rx="3" ry="1.6" />
          ) : mood === 'happy' ? (
            <path className="face-mouth" d="M10.6 21.4 Q16 27 21.4 21.4" strokeWidth="2.2" />
          ) : mood === 'alert' ? (
            <circle className="face-mouth-open" cx="16" cy="23" r="2.2" />
          ) : mood === 'thinking' ? (
            <circle className="face-mouth-open" cx="16" cy="23" r="1.5" />
          ) : (
            <path className="face-mouth" d="M12.6 22.4 Q16 24.7 19.4 22.4" strokeWidth="2" />
          )}
        </g>
      </g>
    </svg>
  );
}
