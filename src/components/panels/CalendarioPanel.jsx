import React from 'react';
import { Calendar } from 'lucide-react';
import { days, months } from '../../utils/helpers';

export default function CalendarioPanel({ now }) {
  const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(<div key={'e' + i} />);
  for (let i = 1; i <= n; i++) cells.push(<div key={i} className={i === now.getDate() ? 'today' : ''}>{i}</div>);

  return (
    <>
      <h3>
        <Calendar size={18} color="var(--accent)" /> Calendario
      </h3>
      <div className="sub">
        {months[now.getMonth()]} {now.getFullYear()}
      </div>
      <div className="cal">
        {[0, 1, 2, 3, 4, 5, 6].map(d => (
          <div key={d} className="wd">
            {days[d][0].toUpperCase()}
          </div>
        ))}
        {cells}
      </div>
    </>
  );
}
