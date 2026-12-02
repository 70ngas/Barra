import React, { useEffect, useRef, useState } from 'react';

/**
 * Cara del asistente que vive en la barra. Reacciona al estado:
 * idle, thinking, talking, happy, listening.
 */
export default function AssistantFace({ mood = 'idle', size = 22 }) {
  const [blink, setBlink] = useState(false);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const timer = useRef(null);

  useEffect(() => {
    const loop = () => {
      setBlink(true);
      setTimeout(() => setBlink(false), 130);
      timer.current = setTimeout(loop, 2600 + Math.random() * 3000);
    };
    timer.current = setTimeout(loop, 1800);
    return () => clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (mood === 'thinking' || mood === 'talking') {
      const h = setInterval(() => setLook({ x: (Math.random() - 0.5) * 2.4, y: (Math.random() - 0.5) * 1.6 }), 420);
      return () => clearInterval(h);
    }
    setLook({ x: 0, y: 0 });
  }, [mood]);

  const eye = (cx) => {
    const height = blink ? 1 : (mood === 'happy' ? 2.4 : 5.5);
    return <ellipse cx={cx + look.x} cy={14 + look.y} rx="3.4" ry={height} fill="currentColor" />;
  };

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="var(--tile)" stroke="var(--border)" />
      <g color="var(--accent)">
        {eye(11.5)}
        {eye(20.5)}
      </g>
      {mood === 'alert' && (
        <>
          <path d="M7.5 7.5 L14 9" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M24.5 7.5 L18 9" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {mood === 'happy' ? (
        <path d="M10 21 Q16 27 22 21" stroke="var(--accent)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      ) : mood === 'talking' ? (
        <ellipse cx="16" cy="23" rx="3" ry="2.6" fill="var(--accent)" />
      ) : mood === 'alert' ? (
        <circle cx="16" cy="23" r="2.3" fill="var(--accent)" />
      ) : mood === 'thinking' ? (
        <path d="M12 23 Q16 20 20 23" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" />
      ) : (
        <path d="M12.5 22.5 Q16 25 19.5 22.5" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}
    </svg>
  );
}
