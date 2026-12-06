import useReveal from '../hooks/useReveal.js';
import useLiveBracket from '../hooks/useLiveBracket.js';
import { enrichMatchesWithPlan, formatKickoffDisplay } from '../data/matchPlan.js';

const ROUND_LABELS = {
  R16: 'Round of 16',
  QF: 'Quarterfinals',
  SF: 'Semi Finals',
  F: 'Final',
};

function TeamSide({ team, score, isWinner, align = 'left' }) {
  const isPlaceholder = Boolean(team?.placeholder) || !team;
  const name = team?.name || 'TBD';
  const logo = team?.logo;
  const initials = team?.placeholder
    ? String(name).replace(/Winner\s+/i, 'W').replace(/\s+/g, '').slice(0, 3).toUpperCase() || 'T'
    : (team?.name || 'TBD').slice(0, 3).toUpperCase();

  return (
    <div
      className={`bracket-team ${align === 'right' ? 'is-right' : ''} ${isWinner ? 'is-winner' : ''} ${
        isPlaceholder ? 'is-tbd' : ''
      } ${team?.placeholder ? 'is-placeholder' : ''}`}
    >
      <div className="bracket-team-identity">
        {logo ? (
          <img className="bracket-crest" src={logo} alt="" width={28} height={28} />
        ) : (
          <span className="bracket-crest bracket-crest-fallback" aria-hidden="true">
            {initials}
          </span>
        )}
        <span className="bracket-team-name">{name}</span>
      </div>
      <span className="bracket-score">{score == null ? '—' : score}</span>
    </div>
  );
}

function MatchCard({ match, mirror = false }) {
  if (!match) {
    return <div className="bracket-match is-empty" aria-hidden="true" />;
  }
  const aWins = match.winner_id && match.team_a_id && match.winner_id === match.team_a_id;
  const bWins = match.winner_id && match.team_b_id && match.winner_id === match.team_b_id;
  const timeLabel = formatKickoffDisplay(match.kickoff_at);

  return (
    <article
      className={`bracket-match ${mirror ? 'is-mirror' : ''} ${match.placeholder ? 'is-placeholder' : ''}`}
    >
      {match.match_no && <div className="bracket-match-no">{match.match_no}</div>}
      <TeamSide team={match.team_a} score={match.score_a} isWinner={aWins} align={mirror ? 'right' : 'left'} />
      <TeamSide team={match.team_b} score={match.score_b} isWinner={bWins} align={mirror ? 'right' : 'left'} />
      <p className="bracket-meta">
        {timeLabel !== '—' ? timeLabel : ''}
        {timeLabel !== '—' && match.slot_min != null ? ` · ${match.slot_min} min` : ''}
        {match.venue ? `${timeLabel !== '—' || match.slot_min != null ? ' · ' : ''}${match.venue}` : ''}
      </p>
    </article>
  );
}

function byRound(matches, round) {
  return (matches || [])
    .filter((m) => m.round === round)
    .sort((a, b) => a.position - b.position);
}

export default function TournamentBracket({ showHeading = true } = {}) {
  const { data, loading, error } = useLiveBracket();
  useReveal();
  const matches = enrichMatchesWithPlan(data?.matches || []);

  const r16 = byRound(matches, 'R16');
  const qf = byRound(matches, 'QF');
  const sf = byRound(matches, 'SF');
  const final = byRound(matches, 'F')[0];

  const leftR16 = r16.filter((m) => m.position < 4);
  const rightR16 = r16.filter((m) => m.position >= 4);
  const leftQf = qf.filter((m) => m.position < 2);
  const rightQf = qf.filter((m) => m.position >= 2);
  const leftSf = sf.find((m) => m.position === 0);
  const rightSf = sf.find((m) => m.position === 1);

  return (
    <section className="section bracket-section" aria-labelledby="tournament-fixtures-heading">
      <div className="container">
        {showHeading ? (
          <div className="section-head bracket-section-head reveal">
            <div>
              <h2 id="tournament-fixtures-heading">Tournament Fixtures</h2>
              <p>
                Knockout path from Round of 16 to the Masters Cup Final. On smaller screens, swipe
                the bracket or use the stacked rounds below.
              </p>
            </div>
          </div>
        ) : (
          <h2 id="tournament-fixtures-heading" className="sr-only">
            Tournament Fixtures
          </h2>
        )}

        {loading && <div className="state-box">Loading bracket…</div>}
        {error && <div className="error-box">{error}</div>}

        {!loading && !error && (
          <>
            <div className="bracket-scroll reveal">
              <div className="bracket-board" role="img" aria-label="Tournament knockout bracket">
                <div className="bracket-col bracket-col-r16">
                  <h3 className="bracket-round-label">{ROUND_LABELS.R16}</h3>
                  <div className="bracket-stack">
                    {leftR16.map((match) => (
                      <MatchCard key={match.match_no || match.id} match={match} />
                    ))}
                  </div>
                </div>

                <div className="bracket-connectors bracket-connectors-lq" aria-hidden="true" />

                <div className="bracket-col bracket-col-qf">
                  <h3 className="bracket-round-label">{ROUND_LABELS.QF}</h3>
                  <div className="bracket-stack bracket-stack-qf">
                    {leftQf.map((match) => (
                      <MatchCard key={match.match_no || match.id} match={match} />
                    ))}
                  </div>
                </div>

                <div className="bracket-connectors bracket-connectors-ls" aria-hidden="true" />

                <div className="bracket-col bracket-col-sf">
                  <h3 className="bracket-round-label">{ROUND_LABELS.SF}</h3>
                  <div className="bracket-stack bracket-stack-sf">
                    <MatchCard match={leftSf} />
                  </div>
                </div>

                <div className="bracket-col bracket-col-final">
                  <h3 className="bracket-round-label">{ROUND_LABELS.F}</h3>
                  <div className="bracket-final-stage">
                    <img
                      className="bracket-trophy"
                      src="/mmfl-logo-transparent.png"
                      alt="Masters Cup trophy"
                      width={120}
                      height={138}
                    />
                    <MatchCard match={final} />
                  </div>
                </div>

                <div className="bracket-col bracket-col-sf is-right-side">
                  <h3 className="bracket-round-label">{ROUND_LABELS.SF}</h3>
                  <div className="bracket-stack bracket-stack-sf">
                    <MatchCard match={rightSf} mirror />
                  </div>
                </div>

                <div className="bracket-connectors bracket-connectors-rs" aria-hidden="true" />

                <div className="bracket-col bracket-col-qf is-right-side">
                  <h3 className="bracket-round-label">{ROUND_LABELS.QF}</h3>
                  <div className="bracket-stack bracket-stack-qf">
                    {rightQf.map((match) => (
                      <MatchCard key={match.match_no || match.id} match={match} mirror />
                    ))}
                  </div>
                </div>

                <div className="bracket-connectors bracket-connectors-rq" aria-hidden="true" />

                <div className="bracket-col bracket-col-r16 is-right-side">
                  <h3 className="bracket-round-label">{ROUND_LABELS.R16}</h3>
                  <div className="bracket-stack">
                    {rightR16.map((match) => (
                      <MatchCard key={match.match_no || match.id} match={match} mirror />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="bracket-mobile-stack reveal">
              {[
                ['R16', r16],
                ['QF', qf],
                ['SF', sf],
                ['F', final ? [final] : []],
              ].map(([round, list]) => (
                <div className="bracket-mobile-round" key={round}>
                  <h3>{ROUND_LABELS[round]}</h3>
                  <div className="bracket-mobile-list">
                    {list.map((match) => (
                      <MatchCard key={match.match_no || match.id} match={match} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
