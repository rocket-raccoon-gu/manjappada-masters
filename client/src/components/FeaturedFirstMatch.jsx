import { Link } from 'react-router-dom';
import useLiveBracket from '../hooks/useLiveBracket.js';
import {
  VENUE_DISPLAY,
  displayScore,
  enrichMatchesWithPlan,
  formatKickoffDisplay,
} from '../data/matchPlan.js';

function Crest({ team }) {
  const name = team?.name || 'TBD';
  const logo = team?.logo;
  if (logo) {
    return <img className="featured-match-crest" src={logo} alt="" width={88} height={88} />;
  }
  const initials = String(name).slice(0, 3).toUpperCase();
  return (
    <span className="featured-match-crest featured-match-crest-fallback" aria-hidden="true">
      {initials}
    </span>
  );
}

export default function FeaturedFirstMatch() {
  const { data, loading } = useLiveBracket();
  const matches = enrichMatchesWithPlan(data?.matches || []);
  const match =
    matches.find((m) => m.match_no === 'M1') ||
    matches.find((m) => m.round === 'R16' && m.position === 0);

  if (loading && !match) {
    return (
      <section className="featured-match-section" aria-label="First match">
        <div className="container">
          <div className="featured-match is-loading">Loading first fixture…</div>
        </div>
      </section>
    );
  }

  if (!match) return null;

  const teamA = match.team_a?.name || 'TBD';
  const teamB = match.team_b?.name || 'TBD';
  const kickoff = formatKickoffDisplay(match.kickoff_at);
  const venue = match.venue || VENUE_DISPLAY;
  const dateLabel = '11 December 2026';

  return (
    <section className="featured-match-section reveal" aria-labelledby="featured-match-heading">
      <div className="container">
        <article className="featured-match">
          <div className="featured-match-rail">
            <p className="featured-match-kicker">First match</p>
            <h2 id="featured-match-heading">
              {match.match_no || 'M1'} · Round of 16
            </h2>
            <p className="featured-match-meta">
              <span>{dateLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{kickoff !== '—' ? kickoff : '2:30 PM'}</span>
              <span aria-hidden="true">·</span>
              <span>{venue}</span>
            </p>
          </div>

          <div className="featured-match-fixture" aria-label={`${teamA} versus ${teamB}`}>
            <div className="featured-match-side">
              <Crest team={match.team_a} />
              <p className="featured-match-name">{teamA}</p>
            </div>
            <div
              className="featured-match-vs"
              aria-label={`Score ${displayScore(match.score_a)} to ${displayScore(match.score_b)}`}
            >
              {displayScore(match.score_a)} - {displayScore(match.score_b)}
            </div>
            <div className="featured-match-side">
              <Crest team={match.team_b} />
              <p className="featured-match-name">{teamB}</p>
            </div>
          </div>

          <div className="featured-match-actions">
            <Link className="btn btn-primary" to="/fixtures">
              Full fixtures
            </Link>
            <Link className="btn btn-ghost" to="/fixtures#match-schedule">
              Match schedule
            </Link>
          </div>
        </article>
      </div>
    </section>
  );
}
