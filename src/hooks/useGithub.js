import { useState, useEffect } from 'react';
import { load, save } from '../utils/helpers';

const LABELS = {
  PushEvent: 'push',
  PullRequestEvent: 'pull request',
  IssuesEvent: 'issue',
  IssueCommentEvent: 'comentario',
  WatchEvent: 'star',
  ForkEvent: 'fork',
  CreateEvent: 'creó',
  ReleaseEvent: 'release'
};

export function useGithub(lang = 'es', enabled = true) {
  const [user, setUserState] = useState(() => load('github_user', ''));
  const [events, setEvents] = useState([]);
  const [repos, setRepos] = useState([]);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);

  const setUser = value => {
    setUserState(value);
    save('github_user', value);
  };

  useEffect(() => {
    if (!enabled) return;
    const h = setInterval(() => setRefresh(r => r + 1), 5 * 60 * 1000);
    return () => clearInterval(h);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (!user) {
      setEvents([]);
      setRepos([]);
      setError(null);
      return;
    }
    let alive = true;
    const name = encodeURIComponent(user.trim());
    const getJson = async url => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('GitHub ' + response.status);
      return response.json();
    };
    // El feed de eventos de GitHub llega con días de retraso (los pushes de
    // hoy pueden no aparecer hasta pasada la semana); el de repos, en
    // cambio, marca pushed_at al momento. Se consultan los dos y se funden.
    // Si una consulta falla se conserva lo anterior, no se vacía la lista.
    getJson(`https://api.github.com/users/${name}/events/public?per_page=10`)
      .then(data => {
        if (!alive) return;
        // GitHub no siempre los entrega en orden estricto por fecha.
        setEvents([...data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
        setError(null);
      })
      .catch(e => {
        if (alive) setError(e.message || (lang === 'en' ? 'GitHub error' : 'Error de GitHub'));
      });
    getJson(`https://api.github.com/users/${name}/repos?sort=pushed_at&direction=desc&per_page=5`)
      .then(data => { if (alive && Array.isArray(data)) setRepos(data); })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user, refresh, lang, enabled]);

  // Eventos del feed + pushes que el feed aún no ha generado (pushed_at de
  // repos más nuevo que el último evento conocido de ese repo).
  const merged = (() => {
    const latestByRepo = new Map();
    for (const ev of events) {
      const repo = ev.repo?.name;
      const t = new Date(ev.created_at).getTime();
      if (repo && !isNaN(t) && t > (latestByRepo.get(repo) || 0)) latestByRepo.set(repo, t);
    }
    const synthetic = repos
      .filter(r => r.full_name && r.pushed_at && new Date(r.pushed_at).getTime() > (latestByRepo.get(r.full_name) || 0))
      .map(r => ({ type: 'PushEvent', repo: { name: r.full_name }, created_at: r.pushed_at }));
    return [...synthetic, ...events].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  })();

  const recent = merged.filter(ev => {
    const d = new Date(ev.created_at);
    return !isNaN(d) && Date.now() - d.getTime() < 24 * 60 * 60 * 1000;
  });

  const label = type => {
    if (lang === 'en') {
      const EN = { IssueCommentEvent: 'comment', CreateEvent: 'created' };
      return EN[type] || LABELS[type] || type;
    }
    return LABELS[type] || type;
  };

  return { user, setUser, events: merged, recent, error, label };
}
