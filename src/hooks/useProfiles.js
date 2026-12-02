import { useCallback } from 'react';
import { load, save } from '../utils/helpers';
import { DEFAULT_WIDGETS } from '../modules.js';

const KEY = 'dock_profiles';

const builtins = [
  { id: 'trabajo', label: 'Trabajo', widgets: ['asistente', 'musica', 'sistema', 'agenda', 'tareas', 'github', 'limites'] },
  { id: 'foco', label: 'Foco', widgets: ['asistente', 'sistema', 'pomodoro', 'tareas'] },
  { id: 'personal', label: 'Personal', widgets: ['asistente', 'musica', 'agenda', 'clima', 'notas'] }
];

const LABELS = {
  trabajo: { es: 'Trabajo', en: 'Work' },
  foco: { es: 'Foco', en: 'Focus' },
  personal: { es: 'Personal', en: 'Personal' },
  actual: { es: 'Actual', en: 'Current' }
};

export function useProfiles(widgets, setWidgets, lang = 'es') {
  const profiles = load(KEY, builtins).map(p => {
    const l = LABELS[p.id];
    return l ? { ...p, label: l[lang] || l.es } : p;
  });

  const saveProfile = useCallback((id, label) => {
    const next = [...load(KEY, builtins).filter(p => p.id !== id), { id, label, widgets: [...widgets] }];
    save(KEY, next);
    return next;
  }, [widgets]);

  const applyProfile = useCallback(id => {
    const p = load(KEY, builtins).find(x => x.id === id);
    if (p?.widgets?.length) setWidgets(p.widgets);
    return p;
  }, [setWidgets]);

  const resetProfile = useCallback(() => setWidgets([...DEFAULT_WIDGETS]), [setWidgets]);

  return { profiles, saveProfile, applyProfile, resetProfile };
}
