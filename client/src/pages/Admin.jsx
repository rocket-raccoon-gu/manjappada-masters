import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getAdminToken, setAdminToken } from '../api';
import DrawWheel from '../components/DrawWheel.jsx';
import {
  applyOptimisticBracketMatch,
  notifyBracketUpdated,
} from '../hooks/useLiveBracket.js';

function buildOptimisticMatchPatch(match, body, teamById) {
  if (!match) return null;
  const patch = { id: match.id };
  if ('team_a_id' in body) {
    const id = body.team_a_id == null || body.team_a_id === '' ? null : Number(body.team_a_id);
    patch.team_a_id = id;
    const team = id ? teamById.get(id) : null;
    patch.team_a = team
      ? { id, name: team.team_name, logo: team.team_logo || null }
      : null;
  }
  if ('team_b_id' in body) {
    const id = body.team_b_id == null || body.team_b_id === '' ? null : Number(body.team_b_id);
    patch.team_b_id = id;
    const team = id ? teamById.get(id) : null;
    patch.team_b = team
      ? { id, name: team.team_name, logo: team.team_logo || null }
      : null;
  }
  return patch;
}

function applyPatchToBracket(prev, patch) {
  if (!patch?.id) return prev;
  return {
    ...prev,
    matches: (prev.matches || []).map((m) => (m.id === patch.id ? { ...m, ...patch } : m)),
  };
}

export default function Admin() {
  const [token, setToken] = useState(getAdminToken());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [tab, setTab] = useState('registration');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [teamsRegistered, setTeamsRegistered] = useState(0);
  const [maxTeams, setMaxTeams] = useState(17);
  const [atCapacity, setAtCapacity] = useState(false);
  const [teams, setTeams] = useState([]);
  const [clubs, setClubs] = useState([]);
  const [openTeamId, setOpenTeamId] = useState(null);
  const [teamDetail, setTeamDetail] = useState(null);
  const [matches, setMatches] = useState([]);
  const [bracket, setBracket] = useState({ rounds: [], matches: [] });
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const [settings, regs, fixtures, clubList, bracketData] = await Promise.all([
      api.settings(),
      api.registrations(),
      api.matches(),
      api.teams(),
      api.bracket({ force: true }).catch(() => ({ rounds: ['R16', 'QF', 'SF', 'F'], matches: [] })),
    ]);
    setRegistrationOpen(settings.registration_open);
    setTeamsRegistered(Number(settings.teams_registered) || regs.length || 0);
    setMaxTeams(Number(settings.max_teams) || 17);
    setAtCapacity(Boolean(settings.at_capacity) || regs.length >= (Number(settings.max_teams) || 17));
    setTeams(regs);
    setMatches(fixtures);
    setClubs(clubList);
    setBracket(bracketData);
  }

  useEffect(() => {
    refresh().catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!openTeamId) {
      setTeamDetail(null);
      return;
    }
    api
      .adminRegistration(openTeamId)
      .then(setTeamDetail)
      .catch((err) => setError(err.message));
  }, [openTeamId]);

  async function login(event) {
    event.preventDefault();
    setError('');
    try {
      const result = await api.adminLogin(password);
      setAdminToken(result.token);
      setToken(result.token);
      setPassword('');
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  function logout() {
    setAdminToken('');
    setToken('');
  }

  async function run(action, { notifyBracket = false, refreshMode = 'full' } = {}) {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await action();
      if (refreshMode === 'bracket') {
        const bracketData =
          result && Array.isArray(result.matches)
            ? result
            : await api
                .bracket({ force: true })
                .catch(() => ({ rounds: ['R16', 'QF', 'SF', 'F'], matches: [] }));
        setBracket(bracketData);
      } else {
        await refresh();
      }
      if (notifyBracket) notifyBracketUpdated();
      if (openTeamId && refreshMode === 'full') {
        setTeamDetail(await api.adminRegistration(openTeamId));
      }
      return result;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  const teamById = useCallback(() => {
    const map = new Map();
    for (const team of teams || []) map.set(Number(team.id), team);
    return map;
  }, [teams]);

  /** Instant wheel/admin pick: optimistic UI + background save (no busy gate). */
  const pickBracketSideOptimistic = useCallback(
    async (matchId, body) => {
      const match = (bracket.matches || []).find((m) => m.id === matchId);
      const previous = match ? { ...match } : null;
      const patch = buildOptimisticMatchPatch(match, body, teamById());
      if (patch) {
        setBracket((prev) => applyPatchToBracket(prev, patch));
        applyOptimisticBracketMatch(patch);
        notifyBracketUpdated(patch);
      }
      try {
        await api.bracketUpdateMatch(matchId, body);
        // Soft reconcile without blocking the wheel
        api
          .bracket({ force: true })
          .then((data) => {
            setBracket(data);
            notifyBracketUpdated();
          })
          .catch(() => {});
      } catch (err) {
        if (previous) {
          const rollback = {
            id: previous.id,
            team_a_id: previous.team_a_id,
            team_b_id: previous.team_b_id,
            team_a: previous.team_a,
            team_b: previous.team_b,
          };
          setBracket((prev) => applyPatchToBracket(prev, rollback));
          applyOptimisticBracketMatch(rollback);
          notifyBracketUpdated(rollback);
        }
        throw err;
      }
    },
    [bracket.matches, teamById]
  );

  if (!token) {
    return (
      <section className="section">
        <div className="container admin-login">
          <div className="page-hero">
            <h1>Admin</h1>
            <p>Sign in to manage registration, teams, fixtures, bracket, and scores.</p>
          </div>
          <form className="register-form" onSubmit={login}>
            <label>
              Password
              <div className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>
            </label>
            <label className="show-password-toggle">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
              <span>Show password</span>
            </label>
            {error && <div className="error-box">{error}</div>}
            <button type="submit" className="btn btn-primary">
              Sign in
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="container">
        <div className="page-hero admin-hero">
          <div>
            <h1>Admin panel</h1>
            <p>Close registration, manage teams, create fixtures, set the knockout bracket, and update scores.</p>
          </div>
          <button type="button" className="chip" onClick={logout}>
            Sign out
          </button>
        </div>

        <div className="filter-row">
          {[
            ['registration', 'Registration'],
            ['teams', 'Teams'],
            ['bracket', 'Bracket'],
            ['fixtures', 'Fixtures'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`chip ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {error && <div className="error-box">{error}</div>}
        {notice && <p className="muted">{notice}</p>}

        {tab === 'registration' && (
          <div className="register-panel">
            <h2>Registration</h2>
            <p className="muted">
              Teams: {teamsRegistered}/{maxTeams}
              {atCapacity ? ' — at capacity (auto-closed)' : ''}
            </p>
            <p className="muted">
              Status:{' '}
              {atCapacity
                ? 'Closed — maximum teams reached'
                : registrationOpen
                  ? 'Open — teams can join'
                  : 'Closed — Join Now is hidden'}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || (!registrationOpen && atCapacity)}
              onClick={() =>
                run(async () => {
                  await api.setRegistrationOpen(!registrationOpen);
                  setNotice(registrationOpen ? 'Registration closed.' : 'Registration opened.');
                })
              }
            >
              {registrationOpen ? 'Close registration' : 'Open registration'}
            </button>
          </div>
        )}

        {tab === 'teams' && (
          <div className="admin-team-list">
            {!teams.length && <p className="muted">No registered teams yet.</p>}
            {teams.map((team) => (
              <article className="admin-team" key={team.id}>
                <div className="admin-team-head">
                  <div>
                    <h3>{team.team_name}</h3>
                    <p className="muted">
                      {team.player_count} players · Captain {team.captain_name}
                    </p>
                  </div>
                  <div className="cta-row">
                    <button
                      type="button"
                      className="chip"
                      onClick={() => setOpenTeamId(openTeamId === team.id ? null : team.id)}
                    >
                      {openTeamId === team.id ? 'Hide' : 'Manage'}
                    </button>
                    <button
                      type="button"
                      className="chip"
                      disabled={busy}
                      onClick={() => {
                        if (!window.confirm(`Remove ${team.team_name}?`)) return;
                        run(async () => {
                          await api.deleteRegistration(team.id);
                          if (openTeamId === team.id) setOpenTeamId(null);
                          setNotice(`${team.team_name} removed.`);
                        });
                      }}
                    >
                      Remove team
                    </button>
                  </div>
                </div>

                {openTeamId === team.id && teamDetail && teamDetail.id === team.id && (
                  <TeamEditor
                    team={teamDetail}
                    busy={busy}
                    onSave={(body) =>
                      run(async () => {
                        await api.updateRegistration(team.id, body);
                        setNotice('Team details updated.');
                      })
                    }
                    onSavePlayer={(playerId, body) =>
                      run(async () => {
                        await api.updatePlayer(playerId, body);
                        setNotice('Player updated.');
                      })
                    }
                    onRemovePlayer={(playerId, name) => {
                      if (!window.confirm(`Remove ${name}?`)) return;
                      run(async () => {
                        await api.deletePlayer(playerId);
                        setNotice(`${name} removed.`);
                      });
                    }}
                  />
                )}
              </article>
            ))}
          </div>
        )}

        {tab === 'bracket' && (
          <BracketManager
            teams={teams}
            bracket={bracket}
            busy={busy}
            onOptimisticPick={pickBracketSideOptimistic}
            onDraw={() =>
              run(
                async () => {
                  const data = await api.bracketDraw();
                  setNotice('Random Round of 16 draw complete.');
                  return data;
                },
                { notifyBracket: true, refreshMode: 'bracket' }
              )
            }
            onAssign={(slots) =>
              run(
                async () => {
                  const data = await api.bracketAssign(slots);
                  setNotice('Round of 16 teams assigned.');
                  return data;
                },
                { notifyBracket: true, refreshMode: 'bracket' }
              )
            }
            onUpdateMatch={(id, body) =>
              run(
                async () => {
                  const data = await api.bracketUpdateMatch(id, body);
                  setNotice('Bracket match updated.');
                  return data;
                },
                { notifyBracket: true, refreshMode: 'bracket' }
              )
            }
            onReset={() => {
              if (!window.confirm('Reset the entire knockout bracket?')) return;
              run(
                async () => {
                  const data = await api.bracketReset();
                  setNotice('Bracket reset.');
                  return data;
                },
                { notifyBracket: true, refreshMode: 'bracket' }
              );
            }}
          />
        )}

        {tab === 'fixtures' && (
          <div className="admin-score-list">
            <div className="register-panel">
              <h2>New fixture</h2>
              <p className="muted">Pick two teams, then set kickoff, venue, and matchday.</p>
              <FixtureForm
                options={fixtureTeamOptions(teams, clubs)}
                nextMatchday={nextMatchday(matches)}
                busy={busy}
                onCreate={(body) =>
                  run(async () => {
                    await api.createMatch(body);
                    setNotice('Fixture added.');
                  })
                }
              />
            </div>

            <h2>Fixtures &amp; scores</h2>
            {!matches.length && <p className="muted">No fixtures yet.</p>}
            {matches.map((match) => (
              <FixtureRow
                key={match.id}
                match={match}
                options={fixtureTeamOptions(teams, clubs)}
                busy={busy}
                onSave={(body) =>
                  run(async () => {
                    await api.updateMatch(match.id, body);
                    setNotice('Fixture updated.');
                  })
                }
                onDelete={() => {
                  if (!window.confirm(`Remove ${match.home_team} vs ${match.away_team}?`)) return;
                  run(async () => {
                    await api.deleteMatch(match.id);
                    setNotice('Fixture removed.');
                  });
                }}
              />
            ))}
          </div>
        )}

        <p className="muted" style={{ marginTop: '2rem' }}>
          <Link to="/">Back to site</Link>
        </p>
      </div>
    </section>
  );
}

function TeamEditor({ team, busy, onSave, onSavePlayer, onRemovePlayer }) {
  const [form, setForm] = useState({
    team_name: team.team_name || '',
    manager_name: team.manager_name || '',
    contact_number: team.contact_number || '',
    email: team.email || '',
    captain_name: team.captain_name || '',
    captain_mobile: team.captain_mobile || '',
    captain_email: team.captain_email || '',
  });

  useEffect(() => {
    setForm({
      team_name: team.team_name || '',
      manager_name: team.manager_name || '',
      contact_number: team.contact_number || '',
      email: team.email || '',
      captain_name: team.captain_name || '',
      captain_mobile: team.captain_mobile || '',
      captain_email: team.captain_email || '',
    });
  }, [team]);

  return (
    <div className="admin-editor">
      <form
        className="form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(form);
        }}
      >
        <label>
          Team Name
          <input value={form.team_name} onChange={(e) => setForm({ ...form, team_name: e.target.value })} />
        </label>
        <label>
          Manager Name
          <input
            value={form.manager_name}
            onChange={(e) => setForm({ ...form, manager_name: e.target.value })}
          />
        </label>
        <label>
          Manager Mobile
          <input
            value={form.contact_number}
            onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
          />
        </label>
        <label>
          Manager Email
          <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label>
          Captain Name
          <input
            value={form.captain_name}
            onChange={(e) => setForm({ ...form, captain_name: e.target.value })}
          />
        </label>
        <label>
          Captain Mobile
          <input
            value={form.captain_mobile}
            onChange={(e) => setForm({ ...form, captain_mobile: e.target.value })}
          />
        </label>
        <label className="form-span">
          Captain Email
          <input
            value={form.captain_email}
            onChange={(e) => setForm({ ...form, captain_email: e.target.value })}
          />
        </label>
        <div className="form-span">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Save team details
          </button>
        </div>
      </form>

      {team.payment_receipt ? (
        <div className="admin-receipt">
          <h3>Payment receipt</h3>
          <a href={team.payment_receipt} target="_blank" rel="noreferrer">
            <img
              src={team.payment_receipt}
              alt={`${team.team_name} payment receipt`}
              className="admin-receipt-img"
            />
          </a>
        </div>
      ) : (
        <p className="muted">No payment receipt on file for this team.</p>
      )}

      <h3>Players</h3>
      {(team.players || []).map((player) => (
        <PlayerEditor
          key={player.id}
          player={player}
          busy={busy}
          onSave={onSavePlayer}
          onRemove={onRemovePlayer}
        />
      ))}
    </div>
  );
}

function PlayerEditor({ player, busy, onSave, onRemove }) {
  const [form, setForm] = useState({
    player_name: player.player_name || '',
    qid_number: player.qid_number || '',
    dob: player.dob || '',
    position: player.position || '',
  });

  useEffect(() => {
    setForm({
      player_name: player.player_name || '',
      qid_number: player.qid_number || '',
      dob: player.dob || '',
      position: player.position || '',
    });
  }, [player]);

  return (
    <form
      className="form-grid admin-player-row"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(player.id, form);
      }}
    >
      <label>
        Player Name
        <input
          value={form.player_name}
          onChange={(e) => setForm({ ...form, player_name: e.target.value })}
        />
      </label>
      <label>
        QID
        <input
          value={form.qid_number}
          onChange={(e) => setForm({ ...form, qid_number: e.target.value })}
        />
      </label>
      <label>
        DOB
        <input
          type="date"
          value={form.dob}
          onChange={(e) => setForm({ ...form, dob: e.target.value })}
        />
      </label>
      <label>
        Position
        <input value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} />
      </label>
      <div className="form-span cta-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Save player
        </button>
        <button
          type="button"
          className="chip"
          disabled={busy}
          onClick={() => onRemove(player.id, player.player_name)}
        >
          Remove player
        </button>
      </div>
    </form>
  );
}

const BRACKET_ROUND_LABELS = {
  R16: 'Round of 16',
  QF: 'Quarterfinals',
  SF: 'Semi Finals',
  F: 'Final',
};

function bracketMatchTitle(match) {
  if (match.round_label) {
    return match.subtitle ? `${match.round_label} (${match.subtitle})` : match.round_label;
  }
  if (match.round === 'F' && match.position === 1) return 'Losers Final (3rd Place)';
  return BRACKET_ROUND_LABELS[match.round] || match.round;
}

function BracketManager({
  teams,
  bracket,
  busy,
  onDraw,
  onAssign,
  onUpdateMatch,
  onOptimisticPick,
  onReset,
}) {
  const r16 = (bracket.matches || [])
    .filter((m) => m.round === 'R16')
    .sort((a, b) => a.position - b.position);

  const [slots, setSlots] = useState(() =>
    Array.from({ length: 8 }, (_, position) => ({
      position,
      team_a_id: r16[position]?.team_a_id != null ? String(r16[position].team_a_id) : '',
      team_b_id: r16[position]?.team_b_id != null ? String(r16[position].team_b_id) : '',
    }))
  );
  const [assignFeedback, setAssignFeedback] = useState('');
  const [scorerEntries, setScorerEntries] = useState([]);

  useEffect(() => {
    api
      .bracketScorers()
      .then((data) => setScorerEntries(data.entries || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const next = (bracket.matches || [])
      .filter((m) => m.round === 'R16')
      .sort((a, b) => a.position - b.position);
    setSlots(
      Array.from({ length: 8 }, (_, position) => ({
        position,
        team_a_id: next[position]?.team_a_id != null ? String(next[position].team_a_id) : '',
        team_b_id: next[position]?.team_b_id != null ? String(next[position].team_b_id) : '',
      }))
    );
  }, [bracket]);

  const laterMatches = (bracket.matches || [])
    .filter((m) => m.round !== 'R16')
    .sort((a, b) => {
      const order = { QF: 1, SF: 2, F: 3 };
      const byRound = (order[a.round] || 9) - (order[b.round] || 9);
      if (byRound) return byRound;
      // M15 (F pos 1) before M16 (F pos 0) in the editor list
      if (a.round === 'F' && b.round === 'F') {
        return (a.match_no || '').localeCompare(b.match_no || '', undefined, { numeric: true });
      }
      return a.position - b.position;
    });

  const allMatches = (bracket.matches || []).slice().sort((a, b) => {
    const order = { R16: 0, QF: 1, SF: 2, F: 3 };
    const byRound = (order[a.round] || 9) - (order[b.round] || 9);
    if (byRound) return byRound;
    if (a.round === 'F' && b.round === 'F') {
      return (a.match_no || '').localeCompare(b.match_no || '', undefined, { numeric: true });
    }
    return a.position - b.position;
  });

  return (
    <div className="admin-bracket-panel">
      <div className="register-panel">
        <h2>Knockout bracket</h2>
        <p className="muted">
          Choose 16 of {teams.length} registered team{teams.length === 1 ? '' : 's'} for the Round of
          16 (cap stays at 17 registrations). Winners advance automatically.
        </p>
        <div className="admin-bracket-actions">
          <button type="button" className="btn btn-primary" disabled={busy || teams.length < 16} onClick={onDraw}>
            Random draw
          </button>
          <button type="button" className="chip" disabled={busy} onClick={onReset}>
            Reset bracket
          </button>
        </div>
        {teams.length < 16 && (
          <p className="muted" style={{ marginTop: '0.75rem' }}>
            Random draw needs 16 registered teams (currently {teams.length}). You can still assign
            teams manually below and save.
          </p>
        )}
      </div>

      <DrawWheel
        teams={teams}
        bracket={bracket}
        busy={busy}
        onPick={onOptimisticPick || onUpdateMatch}
        onClearSlots={() =>
          onAssign(
            Array.from({ length: 8 }, (_, position) => ({
              position,
              team_a_id: null,
              team_b_id: null,
            }))
          )
        }
      />

      <div className="register-panel">
        <h2>Assign Round of 16</h2>
        <p className="muted">
          Pick Team A and Team B for each slot (you can fill only some fixtures), then press Save
          Round of 16. Use Clear on a row to remove that fixture.
        </p>
        <div className="admin-r16-grid">
          {slots.map((slot) => (
            <div className="admin-r16-slot" key={slot.position}>
              <strong>R16-{slot.position + 1}</strong>
              <label>
                Team A
                <select
                  value={slot.team_a_id}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((row) =>
                        row.position === slot.position ? { ...row, team_a_id: e.target.value } : row
                      )
                    )
                  }
                >
                  <option value="">TBD</option>
                  {teams.map((team) => (
                    <option key={`a-${slot.position}-${team.id}`} value={String(team.id)}>
                      {team.team_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Team B
                <select
                  value={slot.team_b_id}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((row) =>
                        row.position === slot.position ? { ...row, team_b_id: e.target.value } : row
                      )
                    )
                  }
                >
                  <option value="">TBD</option>
                  {teams.map((team) => (
                    <option key={`b-${slot.position}-${team.id}`} value={String(team.id)}>
                      {team.team_name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="chip"
                disabled={busy || (!slot.team_a_id && !slot.team_b_id)}
                onClick={() =>
                  setSlots((prev) =>
                    prev.map((row) =>
                      row.position === slot.position
                        ? { ...row, team_a_id: '', team_b_id: '' }
                        : row
                    )
                  )
                }
              >
                Clear
              </button>
            </div>
          ))}
        </div>
        <div className="admin-bracket-actions" style={{ marginTop: '1rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              const payload = slots.map((slot) => ({
                position: slot.position,
                team_a_id: slot.team_a_id ? Number(slot.team_a_id) : null,
                team_b_id: slot.team_b_id ? Number(slot.team_b_id) : null,
              }));
              const filled = payload.filter((s) => s.team_a_id || s.team_b_id).length;
              setAssignFeedback('');
              try {
                await onAssign(payload);
                setAssignFeedback(
                  `Saved ${filled} fixture${filled === 1 ? '' : 's'} — now live on Fixtures.`
                );
              } catch (err) {
                setAssignFeedback(err?.message || 'Save failed — fixtures were not updated.');
              }
            }}
          >
            {busy ? 'Saving…' : 'Save Round of 16'}
          </button>
          <button
            type="button"
            className="chip"
            disabled={busy || slots.every((s) => !s.team_a_id && !s.team_b_id)}
            onClick={() => {
              setSlots((prev) => prev.map((row) => ({ ...row, team_a_id: '', team_b_id: '' })));
              setAssignFeedback('');
            }}
          >
            Clear all slots
          </button>
        </div>
        {busy ? (
          <p className="muted" style={{ marginTop: '0.75rem' }}>
            Saving Round of 16 assignments…
          </p>
        ) : null}
        {!busy && assignFeedback ? (
          <p className="muted" style={{ marginTop: '0.75rem' }}>
            {assignFeedback}
          </p>
        ) : null}
      </div>

      <div className="register-panel">
        <h2>Scores &amp; schedule</h2>
        <p className="muted">
          Edit scores, winner, date/time, and venue. Changing a winner updates the next round.
          {laterMatches.length ? '' : ''}
        </p>
        <div className="admin-score-list">
          {allMatches.map((match) => (
            <BracketMatchEditor
              key={match.id}
              match={match}
              busy={busy}
              onSave={(body) => onUpdateMatch(match.id, body)}
            >
              <ScorersEditor
                match={match}
                entries={scorerEntries.filter((e) => e.match_id === match.id)}
                onSaved={(saved) =>
                  setScorerEntries((prev) => [
                    ...prev.filter((e) => e.match_id !== match.id),
                    ...saved,
                  ])
                }
              />
            </BracketMatchEditor>
          ))}
        </div>
      </div>
    </div>
  );
}

function toBracketDatetimeLocal(value) {
  if (!value) return '';
  return String(value).replace(' ', 'T').slice(0, 16);
}

function scorerRowsFrom(entries) {
  return entries.map((e) => ({
    team_id: String(e.team_id),
    player_name: e.player_name,
    goals: String(e.goals),
  }));
}

function ScorersEditor({ match, entries, onSaved }) {
  const [rows, setRows] = useState(() => scorerRowsFrom(entries));
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const entriesKey = entries.map((e) => `${e.id}:${e.goals}`).join('|');

  useEffect(() => {
    setRows(scorerRowsFrom(entries));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entriesKey]);

  const teams = [match.team_a, match.team_b].filter((t) => t?.id);
  if (teams.length < 2) return null;

  const update = (index, patch) =>
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const save = async () => {
    setSaving(true);
    setStatus('');
    try {
      const data = await api.bracketSaveScorers(
        match.id,
        rows.map((r) => ({
          team_id: Number(r.team_id),
          player_name: r.player_name,
          goals: Number(r.goals),
        }))
      );
      onSaved(data.entries || []);
      setStatus('Scorers saved');
    } catch (err) {
      setStatus(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-scorers">
      <h5>Goal scorers</h5>
      {rows.map((row, index) => (
        <div className="admin-scorer-row" key={index}>
          <select value={row.team_id} onChange={(e) => update(index, { team_id: e.target.value })}>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <input
            value={row.player_name}
            onChange={(e) => update(index, { player_name: e.target.value })}
            placeholder="Player name"
          />
          <input
            type="number"
            min="1"
            value={row.goals}
            onChange={(e) => update(index, { goals: e.target.value })}
            aria-label="Goals"
          />
          <button
            type="button"
            className="chip"
            onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      <div className="cta-row">
        <button
          type="button"
          className="chip"
          onClick={() =>
            setRows((prev) => [...prev, { team_id: String(teams[0].id), player_name: '', goals: '1' }])
          }
        >
          + Add scorer
        </button>
        <button type="button" className="btn btn-secondary" disabled={saving} onClick={save}>
          {saving ? 'Saving…' : 'Save scorers'}
        </button>
        {status ? <span className="muted">{status}</span> : null}
      </div>
    </div>
  );
}

function BracketMatchEditor({ match, busy, onSave, children }) {
  const [scoreA, setScoreA] = useState(match.score_a ?? '');
  const [scoreB, setScoreB] = useState(match.score_b ?? '');
  const [winnerId, setWinnerId] = useState(match.winner_id || '');
  const [penA, setPenA] = useState(match.pen_a ?? '');
  const [penB, setPenB] = useState(match.pen_b ?? '');
  const [kickoff, setKickoff] = useState(toBracketDatetimeLocal(match.kickoff_at));
  const [slotMin, setSlotMin] = useState(match.slot_min ?? '');
  const [venue, setVenue] = useState(match.venue || '');

  useEffect(() => {
    setScoreA(match.score_a ?? '');
    setScoreB(match.score_b ?? '');
    setWinnerId(match.winner_id || '');
    setPenA(match.pen_a ?? '');
    setPenB(match.pen_b ?? '');
    setKickoff(toBracketDatetimeLocal(match.kickoff_at));
    setSlotMin(match.slot_min ?? '');
    setVenue(match.venue || '');
  }, [match]);

  const options = [
    match.team_a ? { id: match.team_a.id, name: match.team_a.name } : null,
    match.team_b ? { id: match.team_b.id, name: match.team_b.name } : null,
  ].filter(Boolean);

  return (
    <form
      className="admin-bracket-match"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          score_a: scoreA === '' ? null : Number(scoreA),
          score_b: scoreB === '' ? null : Number(scoreB),
          pen_a: penA === '' ? null : Number(penA),
          pen_b: penB === '' ? null : Number(penB),
          winner_id: winnerId === '' ? null : Number(winnerId),
          kickoff_at: kickoff || null,
          slot_min: slotMin === '' ? null : Number(slotMin),
          venue: venue || null,
        });
      }}
    >
      <h4>
        {match.match_no || `Match ${match.position + 1}`} · {bracketMatchTitle(match)}
      </h4>
      <p className="muted">
        {match.team_a?.name || 'TBD'} vs {match.team_b?.name || 'TBD'}
      </p>
      <div className="form-grid">
        <label>
          Score A
          <input
            type="number"
            min="0"
            value={scoreA}
            onChange={(e) => setScoreA(e.target.value)}
            placeholder="—"
          />
        </label>
        <label>
          Score B
          <input
            type="number"
            min="0"
            value={scoreB}
            onChange={(e) => setScoreB(e.target.value)}
            placeholder="—"
          />
        </label>
        <label>
          Pens A (shootout)
          <input type="number" min="0" value={penA} onChange={(e) => setPenA(e.target.value)} placeholder="—" />
        </label>
        <label>
          Pens B (shootout)
          <input type="number" min="0" value={penB} onChange={(e) => setPenB(e.target.value)} placeholder="—" />
        </label>
        <label>
          Winner
          <select value={winnerId} onChange={(e) => setWinnerId(e.target.value)}>
            <option value="">TBD</option>
            {options.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date / time
          <input
            type="datetime-local"
            value={kickoff}
            onChange={(e) => setKickoff(e.target.value)}
          />
        </label>
        <label>
          Slot (min)
          <input
            type="number"
            min="0"
            value={slotMin}
            onChange={(e) => setSlotMin(e.target.value)}
            placeholder="20"
          />
        </label>
        <label className="form-span">
          Venue
          <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Mesaimeer Sports Club" />
        </label>
      </div>
      <div className="cta-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Save match
        </button>
        <button
          type="button"
          className="chip"
          disabled={busy}
          onClick={() => {
            setScoreA('');
            setScoreB('');
            setWinnerId('');
            setPenA('');
            setPenB('');
            setKickoff('');
            setVenue('');
            onSave({
              score_a: null,
              score_b: null,
              pen_a: null,
              pen_b: null,
              winner_id: null,
              kickoff_at: null,
              venue: null,
            });
          }}
        >
          Clear result
        </button>
      </div>
      {children}
    </form>
  );
}

function fixtureTeamOptions(registrations, clubs) {
  const fromRegs = (registrations || []).map((team) => ({
    key: `reg-${team.id}`,
    label: team.team_name,
    registration_id: team.id,
  }));
  const names = new Set(fromRegs.map((team) => team.label.toLowerCase()));
  const extraClubs = (clubs || [])
    .filter((club) => !names.has(club.name.toLowerCase()))
    .map((club) => ({
      key: `club-${club.id}`,
      label: club.name,
      team_id: club.id,
    }));
  return [...fromRegs, ...extraClubs];
}

function nextMatchday(matches) {
  return (matches || []).reduce((max, match) => Math.max(max, Number(match.matchday) || 0), 0) + 1;
}

function toDatetimeLocal(value) {
  if (!value) return '';
  return String(value).replace(' ', 'T').slice(0, 16);
}

function payloadFromKey(key, side) {
  if (!key) return {};
  if (key.startsWith('reg-')) return { [`${side}_registration_id`]: Number(key.slice(4)) };
  if (key.startsWith('club-')) return { [`${side}_team_id`]: Number(key.slice(5)) };
  return {};
}

function matchTeamKey(match, side, options) {
  const name = side === 'home' ? match.home_team : match.away_team;
  const id = side === 'home' ? match.home_team_id : match.away_team_id;
  const byReg = options.find((option) => option.registration_id && option.label === name);
  if (byReg) return byReg.key;
  const byClub = options.find((option) => option.team_id === id);
  return byClub ? byClub.key : `club-${id}`;
}

function FixtureForm({ options, nextMatchday: matchdayDefault, busy, onCreate }) {
  const [home, setHome] = useState(options[0]?.key || '');
  const [away, setAway] = useState(options[1]?.key || '');
  const [kickoff, setKickoff] = useState('');
  const [venue, setVenue] = useState('Mesaimeer Sports Club');
  const [matchday, setMatchday] = useState(matchdayDefault || 1);

  useEffect(() => {
    setMatchday(matchdayDefault || 1);
  }, [matchdayDefault]);

  useEffect(() => {
    if (!home && options[0]) setHome(options[0].key);
    if (!away && options[1]) setAway(options[1].key);
  }, [options, home, away]);

  if (!options.length) {
    return <p className="muted">Register at least two teams before making fixtures.</p>;
  }

  return (
    <form
      className="form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        onCreate({
          ...payloadFromKey(home, 'home'),
          ...payloadFromKey(away, 'away'),
          kickoff_at: kickoff,
          venue,
          matchday: Number(matchday),
          status: 'scheduled',
        });
      }}
    >
      <label>
        Home team
        <select value={home} onChange={(e) => setHome(e.target.value)} required>
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Away team
        <select value={away} onChange={(e) => setAway(e.target.value)} required>
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Kickoff
        <input type="datetime-local" value={kickoff} onChange={(e) => setKickoff(e.target.value)} required />
      </label>
      <label>
        Venue
        <input value={venue} onChange={(e) => setVenue(e.target.value)} required />
      </label>
      <label>
        Matchday
        <input
          type="number"
          min="1"
          value={matchday}
          onChange={(e) => setMatchday(e.target.value)}
          required
        />
      </label>
      <div className="form-span">
        <button type="submit" className="btn btn-primary" disabled={busy || options.length < 2}>
          Add fixture
        </button>
      </div>
    </form>
  );
}

function FixtureRow({ match, options, busy, onSave, onDelete }) {
  const [home, setHome] = useState(matchTeamKey(match, 'home', options));
  const [away, setAway] = useState(matchTeamKey(match, 'away', options));
  const [kickoff, setKickoff] = useState(toDatetimeLocal(match.kickoff_at));
  const [venue, setVenue] = useState(match.venue || '');
  const [matchday, setMatchday] = useState(match.matchday || 1);
  const [homeScore, setHomeScore] = useState(match.home_score ?? '');
  const [awayScore, setAwayScore] = useState(match.away_score ?? '');
  const [status, setStatus] = useState(match.status || 'scheduled');

  useEffect(() => {
    setHome(matchTeamKey(match, 'home', options));
    setAway(matchTeamKey(match, 'away', options));
    setKickoff(toDatetimeLocal(match.kickoff_at));
    setVenue(match.venue || '');
    setMatchday(match.matchday || 1);
    setHomeScore(match.home_score ?? '');
    setAwayScore(match.away_score ?? '');
    setStatus(match.status || 'scheduled');
  }, [match, options]);

  return (
    <form
      className="admin-fixture"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          ...payloadFromKey(home, 'home'),
          ...payloadFromKey(away, 'away'),
          kickoff_at: kickoff,
          venue,
          matchday: Number(matchday),
          home_score: homeScore === '' ? null : Number(homeScore),
          away_score: awayScore === '' ? null : Number(awayScore),
          status,
        });
      }}
    >
      <div className="form-grid">
        <label>
          Home team
          <select value={home} onChange={(e) => setHome(e.target.value)}>
            {options.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Away team
          <select value={away} onChange={(e) => setAway(e.target.value)}>
            {options.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kickoff
          <input type="datetime-local" value={kickoff} onChange={(e) => setKickoff(e.target.value)} required />
        </label>
        <label>
          Venue
          <input value={venue} onChange={(e) => setVenue(e.target.value)} required />
        </label>
        <label>
          Matchday
          <input
            type="number"
            min="1"
            value={matchday}
            onChange={(e) => setMatchday(e.target.value)}
            required
          />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="scheduled">scheduled</option>
            <option value="live">live</option>
            <option value="finished">finished</option>
            <option value="postponed">postponed</option>
          </select>
        </label>
        <label>
          Home score
          <input
            type="number"
            min="0"
            value={homeScore}
            onChange={(e) => setHomeScore(e.target.value)}
            placeholder="—"
          />
        </label>
        <label>
          Away score
          <input
            type="number"
            min="0"
            value={awayScore}
            onChange={(e) => setAwayScore(e.target.value)}
            placeholder="—"
          />
        </label>
      </div>
      <div className="cta-row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Save fixture
        </button>
        <button type="button" className="chip" disabled={busy} onClick={onDelete}>
          Remove
        </button>
      </div>
    </form>
  );
}
