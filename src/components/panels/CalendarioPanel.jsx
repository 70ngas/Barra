import React from 'react';
import { Calendar } from 'lucide-react';
import { days, months } from '../../utils/helpers';

export default function CalendarioPanel({ now, lang }) {
  const en = lang === 'en';
  const locale = en ? 'en-GB' : 'es-ES';
  const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthLabel = en
    ? new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(now)
    : `${months[now.getMonth()]} ${now.getFullYear()}`;
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(<div key={'e' + i} />);
  for (let i = 1; i <= n; i++) cells.push(<div key={i} className={i === now.getDate() ? 'today' : ''}>{i}</div>);

  // Domingo primero, igual que la rejilla; en inglés se generan los nombres con Intl.
  const weekdays = en
    ? Array.from({ length: 7 }, (_, d) =>
        new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(2024, 0, 7 + d)).charAt(0).toUpperCase())
    : days.map(d => d[0].toUpperCase());

  return (
    <>
      <h2>
        <Calendar size={18} color="var(--accent)" /> {en ? 'Calendar' : 'Calendario'}
      </h2>
      <div className="sub">
        {monthLabel}
      </div>
      <div className="cal">
        {[0, 1, 2, 3, 4, 5, 6].map(d => (
          <div key={d} className="wd">
            {weekdays[d]}
          </div>
        ))}
        {cells}
      </div>
    </>
  );
}
