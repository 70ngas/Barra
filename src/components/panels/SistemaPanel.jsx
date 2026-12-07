import React from 'react';
import { Cpu, Pin, Eye, Bell, Moon } from 'lucide-react';

export default function SistemaPanel({
  stats, lang,
  alwaysOnTop, setAlwaysOnTop, autoHide, setAutoHide,
  systemAlerts, setSystemAlerts, quiet, setQuiet
}) {
  const en = lang === 'en';
  // Pares exclusivos: activar una opción apaga su pareja.
  const toggle = (value, setValue, setOther, icon, label) => (
    <button
      aria-pressed={!!value}
      className={'opt ' + (value ? 'sel' : '')}
      onClick={() => {
        const next = !value;
        setValue(next);
        if (next) setOther(false);
      }}
    >
      {icon} {label}
    </button>
  );
  const setQuietEnabled = v => setQuiet(q => ({
    ...q, enabled: typeof v === 'function' ? v(q.enabled) : v
  }));

  return (
    <>
      <h2>
        <Cpu size={18} color="var(--accent)" /> {en ? 'System' : 'Sistema'}
      </h2>
      <div className="sub">{en ? 'Live hardware data' : 'Datos de hardware en tiempo real'}</div>
      <div className="meterRow">
        <span>CPU</span>
        <div className="meter"><i style={{ width: stats.cpu + '%' }} /></div>
        <span>{Math.round(stats.cpu)}%</span>
      </div>
      <div className="meterRow">
        <span>{en ? 'Memory' : 'Memoria'}</span>
        <div className="meter"><i style={{ width: stats.ram + '%' }} /></div>
        <span>{Math.round(stats.ram)}%</span>
      </div>
      <div className="row">
        <span>{en ? 'In use' : 'En uso'}</span>
        <span>{stats.ram_used_gb.toFixed(1)} GB {en ? 'of' : 'de'} {stats.ram_total_gb.toFixed(1)} GB</span>
      </div>
      {(stats.gpus || []).length === 0 && (
        <div className="sub" style={{ marginTop: 10 }}>
          {en ? 'No dedicated GPU data' : 'Sin datos de GPU dedicados'}
        </div>
      )}
      {(stats.gpus || []).map((gpu, i) => (
        <div key={i} style={{ marginTop: 10 }}>
          <div className="row" style={{ border: 0 }}>
            <span style={{ fontWeight: 600 }}>{gpu.name}</span>
            <span>{Math.round(gpu.usage)}%</span>
          </div>
          <div className="meterRow">
            <span>VRAM</span>
            <div className="meter"><i style={{ width: (gpu.total_gb > 0 ? (gpu.used_gb / gpu.total_gb) * 100 : 0) + '%' }} /></div>
            <span>{gpu.used_gb.toFixed(1)}/{gpu.total_gb.toFixed(1)} GB</span>
          </div>
        </div>
      ))}

      <h3 className="agenda-subtitle">{en ? 'Quick controls' : 'Controles rápidos'}</h3>
      <div className="grid">
        {toggle(alwaysOnTop, setAlwaysOnTop, setAutoHide, <Pin size={13} aria-hidden="true" />, en ? 'Always on top' : 'Siempre visible')}
        {toggle(autoHide, setAutoHide, setAlwaysOnTop, <Eye size={13} aria-hidden="true" />, en ? 'Auto-hide' : 'Auto-ocultar')}
        {toggle(systemAlerts, setSystemAlerts, setQuietEnabled, <Bell size={13} aria-hidden="true" />, en ? 'Alerts' : 'Alertas')}
        {toggle(quiet?.enabled, setQuietEnabled, setSystemAlerts,
          <Moon size={13} aria-hidden="true" />, en ? 'Quiet hours' : 'No molestar')}
      </div>
    </>
  );
}
