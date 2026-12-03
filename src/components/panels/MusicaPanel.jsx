import React from 'react';
import { Music, Play, Pause, SkipBack, SkipForward } from 'lucide-react';

export default function MusicaPanel({ media, onControl, lang }) {
  const en = lang === 'en';
  const playLabel = media?.is_playing ? (en ? 'Pause' : 'Pausar') : (en ? 'Play' : 'Reproducir');
  return (
    <>
      <h2>
        <Music size={18} color="var(--accent)" /> {en ? 'Media' : 'Multimedia'}
        {media?.app_name && <span className="badge">{media.app_name}</span>}
      </h2>
      <div className="sub">{en ? 'Global playback control on Windows' : 'Control global de reproducción en Windows'}</div>
      {!media ? (
        <div className="media-empty">
          <div className="sub" style={{ margin: 0 }}>
            {en ? 'Nothing is playing right now.' : 'No hay reproducción multimedia activa en este momento.'}
          </div>
        </div>
      ) : (
        <div className="media-box">
          <div className="media-meta">
            <div className="media-title">{media.title || (en ? 'Untitled' : 'Sin título')}</div>
            <div className="media-artist">{media.artist || (en ? 'Unknown artist' : 'Artista desconocido')}</div>
            {media.album && <div className="media-album">{media.album}</div>}
          </div>
          <div className="media-controls">
            <button className="media-btn" onClick={() => onControl('prev')} title={en ? 'Previous' : 'Anterior'} aria-label={en ? 'Previous' : 'Anterior'}>
              <SkipBack size={18} />
            </button>
            <button
              className="media-btn primary"
              onClick={() => onControl('play_pause')}
              title={playLabel}
              aria-label={playLabel}
            >
              {media.is_playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
            </button>
            <button className="media-btn" onClick={() => onControl('next')} title={en ? 'Next' : 'Siguiente'} aria-label={en ? 'Next' : 'Siguiente'}>
              <SkipForward size={18} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
