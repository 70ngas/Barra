import React from 'react';
import { Timer, RotateCcw, Pause, Play } from 'lucide-react';
import { fmtTime } from '../../utils/helpers';
import { t } from '../../i18n/index.js';

export default function PomodoroPanel({ pomo, onStart, onPause, onReset, onMode, lang }) {
  const L = key => t(lang, key);
  const en = lang === 'en';
  const total = pomo.mode === 'focus' ? 25 * 60 : 5 * 60;
  const pct = Math.max(0, Math.min(100, (1 - pomo.remaining / total) * 100));

  return (
    <>
      <h2>
        <Timer size={18} color="var(--accent)" /> {L('focus')}{' '}
        <span className="badge">{pomo.mode === 'focus' ? 'Pomodoro' : (en ? 'Break' : 'Descanso')}</span>
      </h2>
      <div className="sub">{en ? '25 min focus · 5 min break' : '25 min de enfoque · 5 min de descanso'}</div>
      <div className="pomo-time">{fmtTime(pomo.remaining)}</div>
      <div className="meter">
        <i style={{ width: pct + '%' }} />
      </div>
      <div className="grid" style={{ marginTop: 12 }}>
        <button className={'opt ' + (pomo.mode === 'focus' ? 'sel' : '')} onClick={() => onMode('focus')}>
          {en ? 'Focus' : 'Enfocar'}
        </button>
        <button className={'opt ' + (pomo.mode === 'break' ? 'sel' : '')} onClick={() => onMode('break')}>
          {en ? 'Break' : 'Descanso'}
        </button>
      </div>
      <div className="foot">
        <button onClick={onReset}>
          <RotateCcw size={13} /> {en ? 'Reset' : 'Reiniciar'}
        </button>
        {pomo.running ? (
          <button onClick={onPause}>
            <Pause size={13} /> {en ? 'Pause' : 'Pausar'}
          </button>
        ) : (
          <button onClick={onStart}>
            <Play size={13} /> {en ? 'Start' : 'Iniciar'}
          </button>
        )}
      </div>
    </>
  );
}
