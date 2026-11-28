import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';

export function useMedia(onError, intervalMs = 2000) {
  const [media, setMedia] = useState(null);

  const refreshMedia = useCallback(() => {
    invoke('get_media_info').then(setMedia).catch(() => setMedia(null));
  }, []);

  useEffect(() => {
    refreshMedia();
    const h = setInterval(refreshMedia, intervalMs);
    return () => clearInterval(h);
  }, [refreshMedia, intervalMs]);

  const controlMedia = useCallback(
    async action => {
      try {
        await invoke('media_control', { action });
        setTimeout(refreshMedia, 250);
      } catch (e) {
        onError?.('Error multimedia: ' + (e?.message || e));
      }
    },
    [refreshMedia, onError]
  );

  return { media, controlMedia };
}
