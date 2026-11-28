import React from 'react';
import { Music, Play, Pause, SkipBack, SkipForward } from 'lucide-react';

export default function MusicaPanel({ media, onControl }) {
  return (
    <>
      <h3>
        <Music size={18} color="var(--accent)" /> Multimedia
        {media?.app_name && <span className="badge">{media.app_name}</span>}
      </h3>
      <div className="sub">Control global de reproducción en Windows</div>
      {!media ? (
        <div className="media-empty">
          <div className="sub" style={{ margin: 0 }}>
            No hay reproducción multimedia activa en este momento.
          </div>
        </div>
      ) : (
        <div className="media-box">
          <div className="media-meta">
            <div className="media-title">{media.title || 'Sin título'}</div>
            <div className="media-artist">{media.artist || 'Artista desconocido'}</div>
            {media.album && <div className="media-album">{media.album}</div>}
          </div>
          <div className="media-controls">
            <button className="media-btn" onClick={() => onControl('prev')} title="Anterior">
              <SkipBack size={18} />
            </button>
            <button
              className="media-btn primary"
              onClick={() => onControl('play_pause')}
              title={media.is_playing ? 'Pausar' : 'Reproducir'}
            >
              {media.is_playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
            </button>
            <button className="media-btn" onClick={() => onControl('next')} title="Siguiente">
              <SkipForward size={18} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
