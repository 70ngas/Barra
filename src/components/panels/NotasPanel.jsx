import React from 'react';
import { FileText } from 'lucide-react';

export default function NotasPanel({ notes, setNotes }) {
  return (
    <>
      <h3>
        <FileText size={18} color="var(--accent)" /> Notas Rápidas
      </h3>
      <div className="sub">Texto libre guardado localmente</div>
      <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Escribe notas aquí…" />
    </>
  );
}
