import React from 'react';

/** Retrato flotante de Wen. Se muestra solo mientras está hablando. */
export default function WenAvatar({ size = 72, talking = true }) {
  return (
    <svg
      className={'wen-avatar' + (talking ? ' talking' : '')}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label="Wen"
    >
      <circle className="wen-aura" cx="60" cy="58" r="52" />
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
    </svg>
  );
}
