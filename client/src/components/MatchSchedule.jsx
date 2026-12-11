import { Link } from 'react-router-dom';
import useLiveBracket from '../hooks/useLiveBracket.js';
import {
  SCHEDULE_NOTE,
  VENUE_DISPLAY,
  displayScore,
  enrichMatchesWithPlan,
  formatKickoffDisplay,
  penaltyNote,
} from '../data/matchPlan.js';

export default function MatchSchedule({ compact = false } = {}) {
  const { data, loading, error } = useLiveBracket();
  const rows = enrichMatchesWithPlan(data?.matches || []);
  const note = data?.schedule_note || SCHEDULE_NOTE;
  const visible = compact ? rows.slice(0, 5) : rows;

  return (
    <section
      className={`section match-schedule-section ${compact ? 'is-compact' : ''}`}
      id="match-schedule"
      aria-labelledby={compact ? undefined : 'match-schedule-heading'}
      aria-label={compact ? 'Match schedule' : undefined}
    >
      <div className="container">
        <div className="section-head match-schedule-head reveal">
          <div>
            {!compact && <h2 id="match-schedule-heading">Match Schedule</h2>}
            <p className="match-schedule-note">{note}</p>
            <p className="muted">11 December 2026 · {VENUE_DISPLAY}</p>
          </div>
          {compact && (
            <Link to="/fixtures#match-schedule" className="muted">
              Full schedule →
            </Link>
          )}
        </div>

        {loading && !rows.length && <div className="state-box">Loading schedule…</div>}
        {error && !rows.length && <div className="error-box">{error}</div>}

        {!loading && rows.length > 0 && (
          <div className="match-schedule-wrap">
            <table className="match-schedule-table">
              <thead>
                <tr>
                  <th>Match No</th>
                  <th>Round</th>
                  <th>Fixture</th>
                  <th className="num">Score</th>
                  <th>Kick-off</th>
                  <th className="num">Slot (min)</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.match_no || `${row.round}-${row.position}`}>
                    <td className="match-no" data-label="Match No">
                      {row.match_no}
                    </td>
                    <td data-label="Round">{row.round_label || row.round}</td>
                    <td className="fixture-cell" data-label="Fixture">
                      {row.fixture_label}
                    </td>
                    <td className="num match-score" data-label="Score">
                      {displayScore(row.score_a)} - {displayScore(row.score_b)}
                      {penaltyNote(row) ? <small className="match-pens"> ({penaltyNote(row)})</small> : null}
                    </td>
                    <td data-label="Kick-off">{formatKickoffDisplay(row.kickoff_at)}</td>
                    <td className="num" data-label="Slot (min)">
                      {row.slot_min ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {compact && rows.length > visible.length && (
              <p className="muted match-schedule-more">
                Showing first {visible.length} of {rows.length} matches ·{' '}
                <Link to="/fixtures#match-schedule">See full plan</Link>
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
