// Un perfil de la barra guarda solo aspecto: id, etiqueta y widgets.
// Nunca incluye claves de API, URL de proveedor ni ciudad / clima.
export const sanitizeProfile = p => {
  if (!p || typeof p !== 'object') return null;
  const widgets = Array.isArray(p.widgets)
    ? p.widgets.filter(w => typeof w === 'string')
    : [];
  return { id: String(p.id || ''), label: String(p.label || ''), widgets };
};
