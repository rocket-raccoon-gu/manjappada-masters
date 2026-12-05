import { Link } from 'react-router-dom';
import { api } from '../api';
import useApi from '../hooks/useApi';
import useReveal from '../hooks/useReveal.js';
import MatchRow from '../components/MatchRow.jsx';
import Sponsors from '../components/Sponsors.jsx';
import TournamentReel from '../components/TournamentReel.jsx';
import TournamentBracket from '../components/TournamentBracket.jsx';
import HeroCountdown from '../components/HeroCountdown.jsx';
import { isRegistrationAccepting } from '../utils/registration.js';

export default function Home() {
  useReveal();
  const matches = useApi(() => api.matches(), []);
  const standings = useApi(() => api.standings(), []);
  const scorers = useApi(() => api.scorers(), []);
  const settings = useApi(() => api.settings(), []);
  const registrationOpen = isRegistrationAccepting(settings.data);

  const upcoming = (matches.data || [])
    .filter((m) => m.status === 'scheduled' || m.status === 'live')
    .slice(0, 4);
  const tablePreview = (standings.data || []).filter((row) => row.played > 0).slice(0, 5);
  const topScorers = (scorers.data || []).slice(0, 5);

  return (
    <>
      <section className="hero" aria-label="Masters Cup 2026">
        <div className="hero-stage">
          <img
            className="hero-bg"
            src="/mmfl-hero-bg-v2.jpg"
            alt=""
            width={2560}
            height={1280}
            decoding="async"
          />
          <div className="hero-overlay">
            <div className="hero-logos">
              <img
                className="hero-kbfc"
                src="/manjappada-kbfc-supporters-logo.png"
                alt="Manjappada KBFC Supporters Club"
                width={220}
                height={220}
              />
              <img
                className="hero-crest"
                src="/mmfl-logo-transparent.png"
                alt="MMC Manjappada Masters Cup 2026"
                width={554}
                height={640}
                decoding="async"
              />
              <img
                className="hero-qd"
                src="/sponsors/qd-industries-white.webp"
                alt="QD Industries — Title Sponsor"
                width={220}
                height={220}
              />
            </div>
            <div className="hero-headline">
              <p className="hero-line hero-presents">Manjappada presents</p>
              <p className="hero-line hero-title-sponsor">QD Industries</p>
              <h1 className="hero-line hero-masters">Masters Cup</h1>
              <p className="hero-line hero-tournament">7&apos;s Football Tournament 2026</p>
              <HeroCountdown />
            </div>
            <div className="hero-facts">
              <div className="hero-fact hero-age">
                <span>Masters teams</span>
                <strong>Age 35 &amp; above</strong>
              </div>
              <div className="hero-fact hero-date">
                <span>December</span>
                <strong>11</strong>
              </div>
            </div>
          </div>
        </div>
        <div className="hero-band">
          <div className="container hero-band-inner">
            <div className="hero-content">
              <p className="hero-copy">
                Masters teams · Age 35 &amp; above · December 11 · Follow fixtures, standings, and every club in the race.
              </p>
            </div>
            <div className="cta-row">
              {registrationOpen && (
                <Link className="btn btn-primary" to="/register">
                  Join Now
                </Link>
              )}
              <Link className="btn btn-ghost" to="/fixtures">
                View fixtures
              </Link>
              <Link className="btn btn-ghost" to="/rules">
                Rules
              </Link>
            </div>
          </div>
        </div>
      </section>

      <TournamentReel />

      <TournamentBracket />

      <section className="section">
        <div className="container split-two reveal">
          <div>
            <div className="section-head">
              <div>
                <h2>Next kickoffs</h2>
                <p>Upcoming matches across the Masters 7&apos;s calendar.</p>
              </div>
              <Link to="/fixtures" className="muted">
                All fixtures →
              </Link>
            </div>
            {matches.loading && <div className="state-box">Loading fixtures…</div>}
            {matches.error && <div className="error-box">{matches.error}</div>}
            {!matches.loading && !matches.error && (
              <div className="match-list">
                {upcoming.length ? (
                  upcoming.map((match) => <MatchRow key={match.id} match={match} />)
                ) : (
                  <p className="muted">No upcoming matches right now.</p>
                )}
              </div>
            )}
          </div>

          <div>
            <div className="section-head">
              <div>
                <h2>Table</h2>
                <p>Top five after the latest finished matches.</p>
              </div>
            </div>
            {standings.loading && <div className="state-box">Loading table…</div>}
            {standings.error && <div className="error-box">{standings.error}</div>}
            {!standings.loading && !standings.error && (
              <table className="standings-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Club</th>
                    <th className="num">P</th>
                    <th className="num">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {tablePreview.map((row) => (
                    <tr key={row.id}>
                      <td>{row.position}</td>
                      <td>
                        <div className="team-cell">
                          <span className="crest" style={{ background: row.primary_color }}>
                            {row.short_name}
                          </span>
                          {row.name}
                        </div>
                      </td>
                      <td className="num">{row.played}</td>
                      <td className="num">{row.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="section-head" style={{ marginTop: '2.5rem' }}>
              <div>
                <h2>Scorers</h2>
                <p>Golden boot race so far.</p>
              </div>
            </div>
            {scorers.loading && <div className="state-box">Loading scorers…</div>}
            {scorers.error && <div className="error-box">{scorers.error}</div>}
            {!scorers.loading && !scorers.error && (
              <div className="scorer-list">
                {topScorers.map((scorer, index) => (
                  <div className="scorer-row" key={scorer.id}>
                    <span className="muted">{index + 1}</span>
                    <div>
                      <strong>{scorer.name}</strong>
                      <div className="muted">{scorer.team_name}</div>
                    </div>
                    <strong>{scorer.goals}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <Sponsors showAllLink />
    </>
  );
}
