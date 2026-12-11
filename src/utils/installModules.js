/**
 * Decisión de arranque con la selección hecha en el instalador.
 *
 * El instalador deja los módulos elegidos en selected_modules.txt y el
 * backend los devuelve con get_installed_modules. Solo se aplican en el
 * primer arranque: si el usuario ya guardó sus módulos (widgets) o si la
 * selección ya se aplicó una vez (done), no se toca nada.
 *
 * Devuelve la lista válida de ids o null si no hay que aplicar nada.
 */
export function pickInstalledWidgets(ids, validIds, { hasSavedWidgets, done } = {}) {
  if (done || hasSavedWidgets) return null;
  if (!Array.isArray(ids) || !ids.length) return null;
  const valid = new Set(validIds || []);
  const picked = ids.filter(id => valid.has(id));
  return picked.length ? picked : null;
}
