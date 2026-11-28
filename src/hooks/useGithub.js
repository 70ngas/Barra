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

export function useGithub() {
  const [user, setUserState] = useState(() => load('github_user', ''));
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);
  const [refresh, setRefresh] = useState(0);

  const setUser = value => {
    setUserState(value);
    save('github_user', value);
  };

  useEffect(() => {
    const h = setInterval(() => setRefresh(r => r + 1), 10 * 60 * 1000);
    return () => clearInterval(h);
  }, []);

  useEffect(() => {
    if (!user) {
      setEvents([]);
      setError(null);
      return;
    }
    let alive = true;
    fetch(`https://api.github.com/users/${encodeURIComponent(user.trim())}/events/public?per_page=10`)
      .then(response => {
        if (!response.ok) throw new Error('GitHub ' + response.status);
        return response.json();
      })
      .then(data => {
        if (!alive) return;
        setEvents(data);
        setError(null);
      })
      .catch(e => {
        if (alive) {
          setEvents([]);
          setError(e.message || 'Error de GitHub');
        }
      });
    return () => {
      alive = false;
    };
  }, [user, refresh]);

  const recent = events.filter(ev => {
    const d = new Date(ev.created_at);
    return !isNaN(d) && Date.now() - d.getTime() < 24 * 60 * 60 * 1000;
  });

  return { user, setUser, events, recent, error, label: type => LABELS[type] || type };
}
