import React from 'react';
import { FileText } from 'lucide-react';

export default function NotasPanel({ notes, setNotes, lang }) {
  const en = lang === 'en';
  return (
    <>
      <h2>
        <FileText size={18} color="var(--accent)" /> {en ? 'Quick notes' : 'Notas Rápidas'}
      </h2>
      <div className="sub">{en ? 'Free text, saved locally' : 'Texto libre guardado localmente'}</div>
      <textarea value={notes} onChange={e => setNotes(e.target.value)}
        placeholder={en ? 'Write your notes here…' : 'Escribe notas aquí…'} />
    </>
  );
}
