import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const MATCH_NOS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8'];
const WHEEL_COLORS = [
  '#00299c',
  '#f3d117',
  '#1a4db8',
  '#fddd00',
  '#001868',
  '#e8a317',
  '#0b4fd4',
  '#d4b400',
  '#163d8c',
  '#ffcc33',
  '#2456c7',
  '#c9a400',
  '#0033b0',
  '#f0c400',
  '#0e3a9c',
  '#e6b800',
];

const VIEW = 1000;
const CX = VIEW / 2;
const CY = VIEW / 2;
const RADIUS = 460;

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function shortName(name, max = 18) {
  const raw = String(name || 'Team').trim();
  if (raw.length <= max) return raw;
  return `${raw.slice(0, max - 1)}…`;
}

function polar(cx, cy, r, angle) {
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
}

function slicePath(index, count) {
  const slice = (Math.PI * 2) / count;
  // Start at top (-PI/2)
  const start = index * slice - Math.PI / 2;
  const end = start + slice;
  const large = slice > Math.PI ? 1 : 0;
  const p1 = polar(CX, CY, RADIUS, start);
  const p2 = polar(CX, CY, RADIUS, end);
  return `M ${CX} ${CY} L ${p1.x} ${p1.y} A ${RADIUS} ${RADIUS} 0 ${large} 1 ${p2.x} ${p2.y} Z`;
}

function labelPose(index, count) {
  const slice = (Math.PI * 2) / count;
  const mid = index * slice - Math.PI / 2 + slice / 2;
  const r = RADIUS * 0.62;
  const pos = polar(CX, CY, r, mid);
  // Degrees for SVG rotate; keep text roughly upright on left vs right
  let deg = (mid * 180) / Math.PI;
  if (deg > 90 && deg < 270) deg += 180;
  return { x: pos.x, y: pos.y, deg, mid };
}

function r16Matches(bracket) {
  return (bracket?.matches || [])
    .filter((m) => m.round === 'R16')
    .sort((a, b) => a.position - b.position);
}

function historyFromBracket(bracket) {
  const history = [];
  for (const match of r16Matches(bracket)) {
    if (match.team_a_id) {
      history.push({
        matchId: match.id,
        position: match.position,
        matchNo: match.match_no || MATCH_NOS[match.position],
        side: 'a',
        teamId: match.team_a_id,
        teamName: match.team_a?.name || `Team ${match.team_a_id}`,
        teamLogo: match.team_a?.logo || null,
      });
    }
    if (match.team_b_id) {
      history.push({
        matchId: match.id,
        position: match.position,
        matchNo: match.match_no || MATCH_NOS[match.position],
        side: 'b',
        teamId: match.team_b_id,
        teamName: match.team_b?.name || `Team ${match.team_b_id}`,
        teamLogo: match.team_b?.logo || null,
      });
    }
  }
  return history;
}

function nextTarget(history) {
  const filled = new Set(history.map((h) => `${h.position}:${h.side}`));
  for (let position = 0; position < 8; position += 1) {
    for (const side of ['a', 'b']) {
      if (!filled.has(`${position}:${side}`)) {
        return {
          position,
          side,
          matchNo: MATCH_NOS[position],
          sideLabel: side === 'a' ? 'Team A' : 'Team B',
        };
      }
    }
  }
  return null;
}

function ConfettiBurst() {
  const bits = useMemo(
    () =>
      Array.from({ length: 48 }, (_, i) => ({
        id: i,
        left: `${(i * 17 + 7) % 100}%`,
        delay: `${(i % 12) * 0.05}s`,
        color: WHEEL_COLORS[i % WHEEL_COLORS.length],
        rotate: `${(i * 37) % 360}deg`,
      })),
    []
  );
  return (
    <div className="draw-confetti" aria-hidden>
      {bits.map((bit) => (
        <span
          key={bit.id}
          className="draw-confetti-bit"
          style={{
            left: bit.left,
            animationDelay: bit.delay,
            background: bit.color,
            transform: `rotate(${bit.rotate})`,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Wagon-wheel draw for Round of 16 (SVG — reliable at any size / DPR).
 */
export default function DrawWheel({ teams, bracket, busy, onPick, onClearSlots }) {
  const spinRef = useRef(null);
  const rotationRef = useRef(0);
  const poolSeededRef = useRef(false);
  const presentRef = useRef(null);

  const [poolIds, setPoolIds] = useState([]);
  const [started, setStarted] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [lastLanded, setLastLanded] = useState(null);
  const [showReveal, setShowReveal] = useState(false);
  const [localError, setLocalError] = useState('');
  const [pendingRespin, setPendingRespin] = useState(false);
  const [practiceMode, setPracticeMode] = useState(false);
  const [presenting, setPresenting] = useState(false);
  /** Instant picks before/without waiting for parent bracket refetch. */
  const [optimisticPicks, setOptimisticPicks] = useState([]);
  const [landToListMs, setLandToListMs] = useState(null);

  const teamById = useMemo(() => {
    const map = new Map();
    for (const team of teams || []) map.set(Number(team.id), team);
    return map;
  }, [teams]);

  const serverHistory = useMemo(() => historyFromBracket(bracket), [bracket]);

  // Drop optimistic entries once the server bracket has caught up.
  useEffect(() => {
    const serverKeys = new Set(serverHistory.map((h) => `${h.position}:${h.side}:${h.teamId}`));
    setOptimisticPicks((prev) => {
      if (!prev.length) return prev;
      const next = prev.filter(
        (p) => p.practice || !serverKeys.has(`${p.position}:${p.side}:${p.teamId}`)
      );
      return next.length === prev.length ? prev : next;
    });
  }, [serverHistory]);

  const history = useMemo(() => {
    const map = new Map(serverHistory.map((h) => [`${h.position}:${h.side}`, h]));
    for (const pick of optimisticPicks) {
      if (pick.practice) continue;
      map.set(`${pick.position}:${pick.side}`, pick);
    }
    return [...map.values()].sort(
      (a, b) => a.position - b.position || (a.side === 'a' ? -1 : 1)
    );
  }, [serverHistory, optimisticPicks]);

  const assignedIds = useMemo(() => new Set(history.map((h) => Number(h.teamId))), [history]);
  const target = useMemo(() => nextTarget(history), [history]);

  const poolTeams = useMemo(
    () =>
      poolIds
        .map((id) => teamById.get(Number(id)))
        .filter(Boolean)
        .sort((a, b) => String(a.team_name).localeCompare(String(b.team_name))),
    [poolIds, teamById]
  );

  const remaining = useMemo(
    () => poolTeams.filter((t) => !assignedIds.has(Number(t.id))),
    [poolTeams, assignedIds]
  );

  useEffect(() => {
    if (poolSeededRef.current || !(teams || []).length) return;
    poolSeededRef.current = true;
    const assigned = historyFromBracket(bracket).map((h) => Number(h.teamId));
    const preferred = [
      ...assigned,
      ...teams.map((t) => Number(t.id)).filter((id) => !assigned.includes(id)),
    ].slice(0, 16);
    setPoolIds([...new Set(preferred)]);
    if (assigned.length) setStarted(true);
  }, [teams, bracket]);

  useEffect(() => {
    rotationRef.current = rotationDeg;
  }, [rotationDeg]);

  useEffect(
    () => () => {
      if (spinRef.current) cancelAnimationFrame(spinRef.current);
    },
    []
  );

  useEffect(() => {
    function onFsChange() {
      setPresenting(Boolean(document.fullscreenElement));
    }
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const nameMax = remaining.length > 12 ? 12 : remaining.length > 8 ? 14 : 18;
  const logoSize = remaining.length > 12 ? 42 : remaining.length > 8 ? 52 : 64;
  const fontSize = remaining.length > 12 ? 28 : remaining.length > 8 ? 34 : 40;

  function togglePool(id) {
    const num = Number(id);
    setPoolIds((prev) => {
      if (prev.includes(num)) return prev.filter((x) => x !== num);
      if (prev.length >= 16) return prev;
      return [...prev, num];
    });
  }

  function selectAllUpTo16() {
    setPoolIds((teams || []).slice(0, 16).map((t) => Number(t.id)));
  }

  const revealWinner = useCallback((team, currentTarget, { saved }) => {
    setLastLanded({
      matchNo: currentTarget.matchNo,
      sideLabel: currentTarget.sideLabel,
      teamName: team.team_name,
      teamLogo: team.team_logo || null,
      practice: !saved,
    });
    setShowReveal(true);
  }, []);

  const commitPickInstant = useCallback(
    (team, currentTarget, { save }) => {
      const match = r16Matches(bracket).find((m) => m.position === currentTarget.position);
      if (!match?.id) throw new Error('Round of 16 match slot not found');
      const landAt = performance.now();
      const entry = {
        matchId: match.id,
        position: currentTarget.position,
        matchNo: currentTarget.matchNo,
        side: currentTarget.side,
        teamId: Number(team.id),
        teamName: team.team_name,
        teamLogo: team.team_logo || null,
        practice: !save,
      };
      // Optimistic list update first — do not wait for API or reveal.
      setOptimisticPicks((prev) => {
        const key = `${entry.position}:${entry.side}`;
        return [...prev.filter((p) => `${p.position}:${p.side}` !== key), entry];
      });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setLandToListMs(Math.round(performance.now() - landAt));
        });
      });

      revealWinner(team, currentTarget, { saved: save });

      if (!save) return;

      const body =
        currentTarget.side === 'a'
          ? { team_a_id: Number(team.id) }
          : { team_b_id: Number(team.id) };
      // Background save; rollback optimistic entry on failure.
      Promise.resolve(onPick(match.id, body)).catch((err) => {
        setOptimisticPicks((prev) =>
          prev.filter(
            (p) =>
              !(
                p.position === entry.position &&
                p.side === entry.side &&
                Number(p.teamId) === Number(entry.teamId)
              )
          )
        );
        setLocalError(err.message || 'Failed to save pick');
      });
    },
    [bracket, onPick, revealWinner]
  );

  const spin = useCallback(() => {
    if (spinning || busy || !started || !target || remaining.length === 0) return;
    setLocalError('');
    setShowReveal(false);
    setLastLanded(null);
    setLandToListMs(null);
    // Drop ephemeral practice rows so a real draw session stays clean.
    setOptimisticPicks((prev) => prev.filter((p) => !p.practice));

    const count = remaining.length;
    const landIndex = Math.floor(Math.random() * count);
    const sliceDeg = 360 / count;
    // Pointer at top. Segment i center at i*slice + slice/2 from top, clockwise with positive CSS rotate.
    const segmentCenter = landIndex * sliceDeg + sliceDeg / 2;
    const turns = 5 + Math.floor(Math.random() * 3);
    const start = rotationRef.current;
    const startNorm = ((start % 360) + 360) % 360;
    // Rotate so segment center lands under pointer (0° / top)
    let delta = (360 - segmentCenter - startNorm) % 360;
    if (delta <= 0) delta += 360;
    const end = start + turns * 360 + delta;
    const duration = 4200 + Math.random() * 800;
    const t0 = performance.now();
    const currentTarget = target;
    const wheelTeams = remaining;
    const savePick = !practiceMode;
    setSpinning(true);

    const tick = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      const value = start + (end - start) * easeOutCubic(t);
      setRotationDeg(value);
      if (t < 1) {
        spinRef.current = requestAnimationFrame(tick);
        return;
      }
      setSpinning(false);
      const chosen = wheelTeams[landIndex];
      try {
        commitPickInstant(chosen, currentTarget, { save: savePick });
      } catch (err) {
        setLocalError(err.message || 'Failed to apply pick');
      }
    };
    spinRef.current = requestAnimationFrame(tick);
  }, [spinning, busy, started, target, remaining, practiceMode, commitPickInstant]);

  useEffect(() => {
    if (!pendingRespin || busy || spinning || !started || !target || remaining.length === 0) {
      return;
    }
    setPendingRespin(false);
    spin();
  }, [pendingRespin, busy, spinning, started, target, remaining, spin]);

  async function undoLast() {
    if (spinning || busy || !history.length) return;
    setLocalError('');
    const last = history[history.length - 1];
    const body = last.side === 'a' ? { team_a_id: null } : { team_b_id: null };
    setOptimisticPicks((prev) =>
      prev.filter((p) => !(p.position === last.position && p.side === last.side))
    );
    setLastLanded(null);
    setShowReveal(false);
    try {
      await onPick(last.matchId, body);
    } catch (err) {
      setLocalError(err.message || 'Undo failed');
    }
  }

  async function resetDraw() {
    if (spinning || busy) return;
    if (!window.confirm('Clear all Round of 16 teams from this draw?')) return;
    setLocalError('');
    setLastLanded(null);
    setShowReveal(false);
    try {
      await onClearSlots();
      setStarted(false);
    } catch (err) {
      setLocalError(err.message || 'Reset failed');
    }
  }

  async function togglePresent() {
    const node = presentRef.current;
    if (!node) return;
    try {
      if (!document.fullscreenElement) {
        await node.requestFullscreen();
        setPresenting(true);
      } else {
        await document.exitFullscreen();
        setPresenting(false);
      }
    } catch (err) {
      setLocalError(err.message || 'Fullscreen unavailable');
    }
  }

  const progressRows = MATCH_NOS.map((matchNo, position) => {
    const a =
      history.find((h) => h.position === position && h.side === 'a') ||
      optimisticPicks.find((h) => h.position === position && h.side === 'a');
    const b =
      history.find((h) => h.position === position && h.side === 'b') ||
      optimisticPicks.find((h) => h.position === position && h.side === 'b');
    return { matchNo, a, b, position };
  });

  const canStart = poolIds.length >= 2 && poolIds.length <= 16;
  const drawComplete = started && !target;
  const slices = remaining.length
    ? remaining
    : [{ id: 'empty', team_name: 'Add teams', team_logo: null }];

  return (
    <div
      className={`register-panel draw-wheel-panel ${presenting ? 'is-presenting' : ''}`}
      ref={presentRef}
    >
      <div className="draw-wheel-title-row">
        <div>
          <h2>Wagon-wheel draw</h2>
          <p className="muted">
            Pick 2–16 registered teams, then spin one opponent at a time for M1 → M8. Use Present for
            a projector-sized view. Practice mode spins without saving.
          </p>
        </div>
        {started && (
          <button type="button" className="btn btn-primary draw-present-btn" onClick={togglePresent}>
            {presenting ? 'Exit present' : 'Present'}
          </button>
        )}
      </div>

      {!started && (
        <div className="draw-pool">
          <div className="draw-pool-head">
            <strong>
              Draw pool · {poolIds.length}/16
            </strong>
            <div className="admin-bracket-actions">
              <button type="button" className="chip" disabled={busy} onClick={selectAllUpTo16}>
                Select first 16
              </button>
              <button
                type="button"
                className="chip"
                disabled={busy || !poolIds.length}
                onClick={() => setPoolIds([])}
              >
                Clear pool
              </button>
            </div>
          </div>
          {!teams.length && <p className="muted">No registered teams yet.</p>}
          <div className="draw-pool-grid">
            {(teams || []).map((team) => {
              const checked = poolIds.includes(Number(team.id));
              const disabled = !checked && poolIds.length >= 16;
              return (
                <label
                  key={team.id}
                  className={`draw-pool-item ${checked ? 'is-selected' : ''} ${
                    disabled ? 'is-disabled' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled || busy}
                    onChange={() => togglePool(team.id)}
                  />
                  {team.team_logo ? (
                    <img src={team.team_logo} alt="" className="draw-pool-crest" />
                  ) : (
                    <span className="draw-pool-crest is-placeholder" aria-hidden>
                      {String(team.team_name || '?').slice(0, 1)}
                    </span>
                  )}
                  <span className="draw-pool-team-name">{team.team_name}</span>
                </label>
              );
            })}
          </div>
          <div className="admin-bracket-actions" style={{ marginTop: '1rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !canStart}
              onClick={() => {
                setStarted(true);
                setLastLanded(null);
                setShowReveal(false);
                setLocalError('');
              }}
            >
              Start wheel draw
            </button>
            {poolIds.length < 2 && (
              <span className="muted">Select at least 2 teams to start.</span>
            )}
          </div>
        </div>
      )}

      {started && (
        <div className="draw-wheel-layout">
          <div className="draw-wheel-stage">
            <p className="draw-wheel-status">
              {drawComplete
                ? 'Draw complete — all Round of 16 slots filled.'
                : `Next: ${target.matchNo} · ${target.sideLabel}`}
            </p>
            <p className="muted draw-wheel-remaining">
              {remaining.length} team{remaining.length === 1 ? '' : 's'} left on the wheel
              {practiceMode ? ' · Practice mode (not saving)' : ''}
              {landToListMs != null ? ` · Fixture list +${landToListMs}ms` : ''}
            </p>

            <div className="draw-wheel-arena" aria-label="Draw wheel">
              <div className="draw-wheel-pointer" aria-hidden />
              <svg
                className="draw-wheel-svg"
                viewBox={`0 0 ${VIEW} ${VIEW}`}
                role="img"
                aria-label={`${remaining.length} teams on the wheel`}
              >
                <defs>
                  <clipPath id="draw-wheel-logo-clip">
                    <circle cx="0" cy={-logoSize / 2 - 8 + logoSize / 2} r={logoSize / 2} />
                  </clipPath>
                </defs>
                <g
                  style={{
                    transform: `rotate(${rotationDeg}deg)`,
                    transformOrigin: `${CX}px ${CY}px`,
                  }}
                >
                  {slices.map((team, index) => {
                    const pose = labelPose(index, slices.length);
                    const fill = WHEEL_COLORS[index % WHEEL_COLORS.length];
                    const ink = index % 2 === 0 ? '#ffffff' : '#0b1220';
                    return (
                      <g key={team.id ?? `slice-${index}`}>
                        <path
                          d={slicePath(index, slices.length)}
                          fill={fill}
                          stroke="#fff"
                          strokeWidth="4"
                        />
                        <g transform={`translate(${pose.x} ${pose.y}) rotate(${pose.deg})`}>
                          {team.team_logo ? (
                            <image
                              href={team.team_logo}
                              x={-logoSize / 2}
                              y={-logoSize - 8}
                              width={logoSize}
                              height={logoSize}
                              preserveAspectRatio="xMidYMid slice"
                              clipPath="url(#draw-wheel-logo-clip)"
                            />
                          ) : null}
                          <text
                            className="draw-wheel-team-label"
                            x="0"
                            y={team.team_logo ? 22 : 0}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill={ink}
                            fontFamily="Barlow, system-ui, sans-serif"
                            fontWeight="700"
                            fontSize={fontSize}
                          >
                            {shortName(team.team_name, nameMax)}
                          </text>
                        </g>
                      </g>
                    );
                  })}
                  <circle cx={CX} cy={CY} r="78" fill="#001868" stroke="#f3d117" strokeWidth="10" />
                  <text
                    x={CX}
                    y={CY + 6}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#f3d117"
                    fontFamily="Anton, Impact, sans-serif"
                    fontSize="42"
                    letterSpacing="2"
                  >
                    SPIN
                  </text>
                </g>
              </svg>
            </div>

            <div className="admin-bracket-actions draw-wheel-controls">
              <button
                type="button"
                className="btn btn-primary draw-spin-btn"
                disabled={busy || spinning || drawComplete || remaining.length === 0}
                onClick={spin}
              >
                {spinning ? 'Spinning…' : 'Spin'}
              </button>
              <label className="draw-practice-toggle">
                <input
                  type="checkbox"
                  checked={practiceMode}
                  disabled={spinning}
                  onChange={(e) => setPracticeMode(e.target.checked)}
                />
                Practice (don&apos;t save)
              </label>
              <button
                type="button"
                className="chip"
                disabled={busy || spinning || !history.length}
                onClick={undoLast}
              >
                Undo last pick
              </button>
              <button
                type="button"
                className="chip"
                disabled={busy || spinning || !history.length}
                onClick={async () => {
                  await undoLast();
                  setPendingRespin(true);
                }}
                title="Undo the last pick and spin again"
              >
                Respin last
              </button>
              <button type="button" className="chip" disabled={busy || spinning} onClick={resetDraw}>
                {busy ? 'Resetting…' : 'Reset draw'}
              </button>
              {!drawComplete && poolIds.length > 0 && (
                <button
                  type="button"
                  className="chip"
                  disabled={busy || spinning || history.length > 0}
                  onClick={() => setStarted(false)}
                >
                  Edit pool
                </button>
              )}
            </div>
            {localError && <div className="error-box">{localError}</div>}
          </div>

          <div className="draw-progress">
            <h3>Assigned so far</h3>
            <ol className="draw-progress-list">
              {progressRows.map((row) => {
                const isCurrent = target && target.position === row.position;
                return (
                  <li
                    key={row.matchNo}
                    className={`draw-progress-item ${isCurrent ? 'is-current' : ''} ${
                      row.a && row.b ? 'is-complete' : ''
                    }`}
                  >
                    <span className="draw-progress-match">{row.matchNo}</span>
                    <span className="draw-progress-fixture">
                      {row.a?.teamName || '—'} <span className="muted">v</span>{' '}
                      {row.b?.teamName || '—'}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {showReveal && lastLanded && (
        <div className="draw-reveal" role="dialog" aria-modal="true" aria-label="Drawn team">
          <ConfettiBurst />
          <div className="draw-reveal-card">
            <p className="draw-reveal-kicker">
              {lastLanded.matchNo} · {lastLanded.sideLabel}
              {lastLanded.practice ? ' · Practice' : ''}
            </p>
            {lastLanded.teamLogo ? (
              <img src={lastLanded.teamLogo} alt="" className="draw-reveal-logo" />
            ) : (
              <span className="draw-reveal-logo is-placeholder" aria-hidden>
                {String(lastLanded.teamName || '?').slice(0, 1)}
              </span>
            )}
            <h3 className="draw-reveal-name">{lastLanded.teamName}</h3>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setShowReveal(false);
                setOptimisticPicks((prev) => prev.filter((p) => !p.practice));
              }}
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
