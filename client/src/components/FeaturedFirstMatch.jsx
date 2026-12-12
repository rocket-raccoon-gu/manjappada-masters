import { Link } from 'react-router-dom';
import useLiveBracket from '../hooks/useLiveBracket.js';
import {
  VENUE_DISPLAY,
  displayScore,
  enrichMatchesWithPlan,
  formatKickoffDisplay,
  penaltyNote,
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
  const byKickoff = matches
    .slice()
    .sort((a, b) => String(a.kickoff_at || '').localeCompare(String(b.kickoff_at || '')));
  const match =
    byKickoff.find((m) => !m.winner_id && m.team_a?.id && m.team_b?.id) ||
    matches.find((m) => m.match_no === 'M16') ||
    matches.find((m) => m.match_no === 'M1');
  const isFinished = Boolean(match?.winner_id);
  const isLive = !isFinished && (match?.score_a != null || match?.score_b != null);
  const champion =
    isFinished && match?.match_no === 'M16'
      ? match.team_a_id === match.winner_id
        ? match.team_a?.name
        : match.team_b_id === match.winner_id
          ? match.team_b?.name
          : null
      : null;
  const kicker = isFinished
    ? match?.match_no === 'M16'
      ? 'Champions'
      : 'Result'
    : isLive
      ? 'Live now'
      : match?.match_no === 'M1'
        ? 'First match'
        : 'Next match';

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
            <p className={`featured-match-kicker${isLive ? ' is-live' : ''}`}>{kicker}</p>
            <h2 id="featured-match-heading">
              {champion
                ? `${champion} · Champions`
                : `${match.match_no || 'M1'} · ${match.round_label || 'Round of 16'}`}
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
              {penaltyNote(match) ? <small className="featured-match-pens">({penaltyNote(match)})</small> : null}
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
