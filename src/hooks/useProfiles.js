import { useCallback } from 'react';
import { load, save } from '../utils/helpers';
import { DEFAULT_WIDGETS } from '../modules.js';

const KEY = 'dock_profiles';

// Traduce los perfiles guardados con los ids clásicos.
const LABELS = {
  trabajo: { es: 'Trabajo', en: 'Work' },
  foco: { es: 'Foco', en: 'Focus' },
  personal: { es: 'Personal', en: 'Personal' },
  actual: { es: 'Actual', en: 'Current' }
};

const storedProfiles = () => {
  const stored = load(KEY, []);
  return Array.isArray(stored) ? stored : [];
};

export function useProfiles(widgets, setWidgets, lang = 'es') {
  const profiles = storedProfiles().map(p => {
    const l = LABELS[p.id];
    return l ? { ...p, label: l[lang] || l.es } : p;
  });

  const saveProfile = useCallback((id, label) => {
    const next = [...storedProfiles().filter(p => p.id !== id), { id, label, widgets: [...widgets] }];
    save(KEY, next);
    return next;
  }, [widgets]);

  const applyProfile = useCallback(id => {
    const p = storedProfiles().find(x => x.id === id);
    if (p?.widgets?.length) setWidgets(p.widgets);
    return p;
  }, [setWidgets]);

  const resetProfile = useCallback(() => setWidgets([...DEFAULT_WIDGETS]), [setWidgets]);

  return { profiles, saveProfile, applyProfile, resetProfile };
}
