import React, { useEffect, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';

const pad = n => String(n).padStart(2, '0');

/** Hora y minuto en desplegables: no dependen del idioma de Windows. */
export function TimeSelects({ value, onChange, lang }) {
  const en = lang === 'en';
  const [h, m] = String(value || '00:00').split(':').map(Number);
  const hour = Number.isFinite(h) ? h : 0;
  const minute = Number.isFinite(m) ? m : 0;
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!minutes.includes(minute)) minutes.push(minute);
  minutes.sort((a, b) => a - b);
  return (
    <span className="time-selects">
      <select aria-label={en ? 'Hour' : 'Hora'} value={hour}
        onChange={e => onChange(`${pad(+e.target.value)}:${pad(minute)}`)}>
        {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{pad(i)}</option>)}
      </select>
      <span aria-hidden="true">:</span>
      <select aria-label={en ? 'Minute' : 'Minuto'} value={minute}
        onChange={e => onChange(`${pad(hour)}:${pad(+e.target.value)}`)}>
        {minutes.map(m => <option key={m} value={m}>{pad(m)}</option>)}
      </select>
    </span>
  );
}

/**
 * Campo de fecha y hora localizado por la app (no por Windows): botón con la
 * fecha elegida, calendario desplegable y hora/minuto en desplegables.
 */
export default function DateTimeField({ value, onChange, lang, showTime = true, onOpenChange }) {
  const en = lang === 'en';
  const locale = en ? 'en-GB' : 'es-ES';
  const parsed = value ? new Date(value) : null;
  const selected = parsed && !isNaN(parsed.getTime()) ? parsed : null;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => selected || new Date());
  const [hour, setHour] = useState(selected ? selected.getHours() : 9);
  const [minute, setMinute] = useState(selected ? selected.getMinutes() : 0);

  useEffect(() => {
    if (!selected) return;
    setHour(selected.getHours());
    setMinute(selected.getMinutes());
  }, [value]);

  useEffect(() => { onOpenChange?.(open); }, [open, onOpenChange]);

  const emit = (date, h, m) => {
    const d = date ? new Date(date) : new Date();
    d.setHours(h, m, 0, 0);
    onChange(d.toISOString());
  };

  const year = view.getFullYear();
  const month = view.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const monthLabel = view.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 7 + i).toLocaleDateString(locale, { weekday: 'narrow' }));
  const text = selected
    ? selected.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
    : (en ? 'Pick date and time' : 'Elegir fecha y hora');
  const minutes = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!minutes.includes(minute)) minutes.push(minute);
  minutes.sort((a, b) => a - b);

  return (
    <div className="dt-field">
      <div className="dt-row">
        <button type="button" className={'dt-date' + (open ? ' open' : '')}
          onClick={() => { if (!open) setView(selected || new Date()); setOpen(o => !o); }}
          aria-expanded={open} aria-label={en ? 'Choose date' : 'Elegir fecha'}>
          <CalendarDays size={13} aria-hidden="true" />
          <span>{text}</span>
        </button>
        {value && (
          <button type="button" className="dt-clear" aria-label={en ? 'Clear date' : 'Borrar fecha'}
            onClick={() => { onChange(''); setOpen(false); }}>
            <X size={12} />
          </button>
        )}
      </div>
      {open && (
        <div className="dt-cal">
          <div className="dt-cal-head">
            <button type="button" onClick={() => setView(new Date(year - 1, month, 1))} aria-label={en ? 'Previous year' : 'Año anterior'}>«</button>
            <button type="button" onClick={() => setView(new Date(year, month - 1, 1))} aria-label={en ? 'Previous month' : 'Mes anterior'}>‹</button>
            <strong>{monthLabel}</strong>
            <button type="button" onClick={() => setView(new Date(year, month + 1, 1))} aria-label={en ? 'Next month' : 'Mes siguiente'}>›</button>
            <button type="button" onClick={() => setView(new Date(year + 1, month, 1))} aria-label={en ? 'Next year' : 'Año siguiente'}>»</button>
          </div>
          <div className="dt-cal-grid">
            {weekdays.map((w, i) => <span key={'w' + i} className="dt-wd" aria-hidden="true">{w}</span>)}
            {Array.from({ length: firstDow }, (_, i) => <span key={'e' + i} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = i + 1;
              const date = new Date(year, month, day);
              const isSel = !!selected && selected.getFullYear() === year
                && selected.getMonth() === month && selected.getDate() === day;
              const isToday = today.getFullYear() === year
                && today.getMonth() === month && today.getDate() === day;
              return (
                <button key={day} type="button"
                  className={'dt-day' + (isSel ? ' sel' : '') + (isToday ? ' today' : '')}
                  aria-label={date.toLocaleDateString(locale, { dateStyle: 'full' })}
                  aria-pressed={isSel}
                  onClick={() => { emit(date, hour, minute); setOpen(false); }}>
                  {day}
                </button>
              );
            })}
          </div>
          {showTime && (
            <div className="dt-cal-time">
              <span>{en ? 'Time' : 'Hora'}</span>
              <span className="dt-time-group">
                <select className="dt-time" aria-label={en ? 'Hour' : 'Hora'} value={hour}
                  onChange={e => { const h = +e.target.value; setHour(h); emit(selected, h, minute); }}>
                  {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{pad(i)}</option>)}
                </select>
                <span className="dt-colon" aria-hidden="true">:</span>
                <select className="dt-time" aria-label={en ? 'Minute' : 'Minuto'} value={minute}
                  onChange={e => { const m = +e.target.value; setMinute(m); emit(selected, hour, m); }}>
                  {minutes.map(m => <option key={m} value={m}>{pad(m)}</option>)}
                </select>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
