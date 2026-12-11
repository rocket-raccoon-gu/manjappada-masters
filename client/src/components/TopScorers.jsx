import { useEffect, useState } from 'react';
import { api } from '../api.js';

const POLL_MS = 20000;

export default function TopScorers({ limit = 10 } = {}) {
  const [scorers, setScorers] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      api
        .bracketScorers()
        .then((data) => {
          if (!alive) return;
          setScorers(data.scorers || []);
          setLoaded(true);
        })
        .catch(() => alive && setLoaded(true));
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  if (loaded && !scorers.length) return null;

  const visible = scorers.slice(0, limit);

  return (
    <section className="section top-scorers-section" id="top-scorers" aria-labelledby="top-scorers-heading">
      <div className="container">
        <div className="section-head">
          <h2 id="top-scorers-heading">Top Scorers</h2>
        </div>
        {!loaded ? (
          <div className="state-box">Loading scorers…</div>
        ) : (
          <ol className="top-scorers-list">
            {visible.map((s, index) => (
              <li key={`${s.team_id}-${s.player_id || s.player_name}`} className="top-scorer-row">
                <span className="top-scorer-rank">{index + 1}</span>
                <span className="top-scorer-name">
                  {s.player_name}
                  <small>{s.team_name}</small>
                </span>
                <span className="top-scorer-goals">
                  {s.goals}
                  <small>{s.goals === 1 ? 'goal' : 'goals'}</small>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
