import { useCallback, useEffect, useRef, useState } from 'react';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { getVersion } from '@tauri-apps/api/app';

// Comprueba GitHub Releases al arrancar y deja instalar la versión nueva sin
// salir de la barra. La descarga la firma el plugin y se verifica con la
// clave pública de tauri.conf.json.
const AUTO_CHECK_MS = 8000;
const RECHECK_MS = 6 * 60 * 60 * 1000;

export function useUpdater() {
  const [status, setStatus] = useState('idle'); // idle | checking | available | uptodate | downloading | installing | error
  const [version, setVersion] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [currentVersion, setCurrentVersion] = useState('');
  const updateRef = useRef(null);
  const busyRef = useRef(false);

  useEffect(() => {
    getVersion().then(setCurrentVersion).catch(() => {});
  }, []);

  const checkNow = useCallback(async ({ silent = false } = {}) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    if (!silent) { setStatus('checking'); setError(''); }
    try {
      const update = await check();
      if (update) {
        updateRef.current = update;
        setVersion(update.version);
        setNotes(update.body || '');
        setStatus('available');
        return update;
      }
      updateRef.current = null;
      if (!silent) setStatus('uptodate');
      return null;
    } catch (e) {
      const msg = String(e?.message || e);
      // Antes de la primera release con latest.json el endpoint da 404:
      // no es un fallo, simplemente no hay nada que instalar.
      if (/release JSON|404|not found/i.test(msg)) {
        updateRef.current = null;
        if (!silent) setStatus('uptodate');
        return null;
      }
      if (!silent) {
        setError(msg);
        setStatus('error');
      }
      return null;
    } finally {
      busyRef.current = false;
    }
  }, []);

  const install = useCallback(async () => {
    const update = updateRef.current;
    if (!update || busyRef.current) return;
    busyRef.current = true;
    setStatus('downloading');
    setError('');
    setProgress(0);
    let total = 0;
    let received = 0;
    try {
      await update.downloadAndInstall(event => {
        if (event.event === 'Started') {
          total = event.data?.contentLength || 0;
        } else if (event.event === 'Progress') {
          received += event.data?.chunkLength || 0;
          if (total > 0) setProgress(Math.min(100, Math.round((received / total) * 100)));
        } else if (event.event === 'Finished') {
          setProgress(100);
          setStatus('installing');
        }
      });
      await relaunch();
    } catch (e) {
      setError(e?.message || String(e));
      setStatus('error');
      busyRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    const first = setTimeout(() => { checkNow({ silent: false }); }, AUTO_CHECK_MS);
    const timer = setInterval(() => { checkNow({ silent: true }); }, RECHECK_MS);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [checkNow]);

  return {
    status, version, notes, error, progress, currentVersion,
    check: checkNow, install,
    available: status === 'available' || status === 'downloading' || status === 'installing',
  };
}
