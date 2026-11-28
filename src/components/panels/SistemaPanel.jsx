import React from 'react';
import { Cpu } from 'lucide-react';

export default function SistemaPanel({ stats }) {
  return (
    <>
      <h3>
        <Cpu size={18} color="var(--accent)" /> Sistema
      </h3>
      <div className="sub">Datos de hardware en tiempo real</div>
      <div className="meterRow">
        <span>CPU</span>
        <div className="meter">
          <i style={{ width: stats.cpu + '%' }} />
        </div>
        <span>{Math.round(stats.cpu)}%</span>
      </div>
      <div className="meterRow">
        <span>Memoria</span>
        <div className="meter">
          <i style={{ width: stats.ram + '%' }} />
        </div>
        <span>{Math.round(stats.ram)}%</span>
      </div>
      <div className="row">
        <span>En uso</span>
        <span>
          {stats.ram_used_gb.toFixed(1)} GB de {stats.ram_total_gb.toFixed(1)} GB
        </span>
      </div>
      {(stats.gpus || []).length === 0 && (
        <div className="sub" style={{ marginTop: 10 }}>
          Sin datos de GPU dedicados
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
            <div className="meter">
              <i style={{ width: (gpu.total_gb > 0 ? (gpu.used_gb / gpu.total_gb) * 100 : 0) + '%' }} />
            </div>
            <span>
              {gpu.used_gb.toFixed(1)}/{gpu.total_gb.toFixed(1)} GB
            </span>
          </div>
        </div>
      ))}
    </>
  );
}
