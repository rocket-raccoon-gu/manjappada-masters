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

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function shortName(name, max = 14) {
  const raw = String(name || 'Team').trim();
  if (raw.length <= max) return raw;
  return `${raw.slice(0, max - 1)}…`;
}

function r16Matches(bracket) {
  return (bracket?.matches || [])
    .filter((m) => m.round === 'R16')
    .sort((a, b) => a.position - b.position);
}

/** Derive pick history from current R16 assignments (left-to-right, A then B). */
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

/**
 * Wagon-wheel draw for Round of 16.
 * Picks one opponent at a time and persists via onPick / onClearSlots.
 */
export default function DrawWheel({ teams, bracket, busy, onPick, onClearSlots }) {
  const canvasRef = useRef(null);
  const spinRef = useRef(null);
  const logoCache = useRef(new Map());
  const rotationRef = useRef(0);
  const poolSeededRef = useRef(false);

  const [poolIds, setPoolIds] = useState([]);
  const [started, setStarted] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [lastLanded, setLastLanded] = useState(null);
  const [localError, setLocalError] = useState('');
  const [pendingRespin, setPendingRespin] = useState(false);

  const teamById = useMemo(() => {
    const map = new Map();
    for (const team of teams || []) map.set(Number(team.id), team);
    return map;
  }, [teams]);

  const history = useMemo(() => historyFromBracket(bracket), [bracket]);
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

  // Seed pool from registered teams (cap 16) once — never re-fill after Clear pool.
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

  // Keep canvas rotation ref in sync for animation start.
  useEffect(() => {
    rotationRef.current = rotation;
  }, [rotation]);

  // Preload logos for wheel segments.
  useEffect(() => {
    for (const team of remaining) {
      const src = team.team_logo;
      if (!src || logoCache.current.has(team.id)) continue;
      const img = new Image();
      img.onload = () => {
        logoCache.current.set(team.id, img);
      };
      img.src = src;
    }
  }, [remaining]);

  const drawWheel = useCallback(
    (angle) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const cssSize = Math.min(canvas.clientWidth || 320, 420);
      const size = cssSize * dpr;
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
      }
      const cx = size / 2;
      const cy = size / 2;
      const radius = size * 0.46;
      ctx.clearRect(0, 0, size, size);

      const slices = remaining.length ? remaining : [{ id: 'empty', team_name: 'Add teams' }];
      const slice = (Math.PI * 2) / slices.length;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      slices.forEach((team, index) => {
        const start = index * slice - Math.PI / 2;
        const end = start + slice;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, radius, start, end);
        ctx.closePath();
        ctx.fillStyle = WHEEL_COLORS[index % WHEEL_COLORS.length];
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = Math.max(1.5, size * 0.004);
        ctx.stroke();

        // Label
        ctx.save();
        ctx.rotate(start + slice / 2);
        ctx.textAlign = 'center';
        ctx.fillStyle = index % 2 === 0 ? '#ffffff' : '#0b1220';
        ctx.font = `700 ${Math.max(10, size * 0.028)}px Barlow, system-ui, sans-serif`;
        const labelX = radius * 0.62;
        const logo = logoCache.current.get(team.id);
        if (logo && logo.complete) {
          const logoSize = Math.min(radius * 0.16, size * 0.06);
          ctx.drawImage(logo, labelX - logoSize / 2, -logoSize * 1.35, logoSize, logoSize);
        }
        ctx.fillText(shortName(team.team_name, slices.length > 10 ? 10 : 14), labelX, 0);
        ctx.restore();
      });

      // Hub
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = '#001868';
      ctx.fill();
      ctx.strokeStyle = '#f3d117';
      ctx.lineWidth = Math.max(3, size * 0.008);
      ctx.stroke();
      ctx.fillStyle = '#f3d117';
      ctx.font = `700 ${Math.max(11, size * 0.035)}px Anton, Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SPIN', 0, 2);
      ctx.restore();

      // Pointer
      ctx.beginPath();
      ctx.moveTo(cx, cy - radius - size * 0.02);
      ctx.lineTo(cx - size * 0.035, cy - radius + size * 0.05);
      ctx.lineTo(cx + size * 0.035, cy - radius + size * 0.05);
      ctx.closePath();
      ctx.fillStyle = '#e11d2e';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, size * 0.005);
      ctx.stroke();
    },
    [remaining]
  );

  useEffect(() => {
    drawWheel(rotation);
  }, [drawWheel, rotation, remaining]);

  useEffect(() => {
    const onResize = () => drawWheel(rotationRef.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawWheel]);

  useEffect(
    () => () => {
      if (spinRef.current) cancelAnimationFrame(spinRef.current);
    },
    []
  );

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

  const persistPick = useCallback(
    async (team, currentTarget) => {
      const match = r16Matches(bracket).find((m) => m.position === currentTarget.position);
      if (!match?.id) throw new Error('Round of 16 match slot not found');
      const body =
        currentTarget.side === 'a'
          ? { team_a_id: Number(team.id) }
          : { team_b_id: Number(team.id) };
      await onPick(match.id, body);
      setLastLanded({
        matchNo: currentTarget.matchNo,
        sideLabel: currentTarget.sideLabel,
        teamName: team.team_name,
      });
    },
    [bracket, onPick]
  );

  const spin = useCallback(() => {
    if (spinning || busy || !started || !target || remaining.length === 0) return;
    setLocalError('');
    setLastLanded(null);

    const count = remaining.length;
    const landIndex = Math.floor(Math.random() * count);
    const slice = (Math.PI * 2) / count;
    // Pointer is at top (-PI/2). Segment centers are at index*slice after rotation.
    const targetAngle = (Math.PI * 2 - (landIndex * slice + slice / 2)) % (Math.PI * 2);
    const turns = 5 + Math.floor(Math.random() * 3);
    const start = rotationRef.current;
    const startNorm = ((start % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let delta = targetAngle - startNorm;
    if (delta <= 0) delta += Math.PI * 2;
    const end = start + turns * Math.PI * 2 + delta;
    const duration = 3800 + Math.random() * 800;
    const t0 = performance.now();
    const currentTarget = target;
    const wheelTeams = remaining;
    setSpinning(true);

    const tick = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      const value = start + (end - start) * easeOutCubic(t);
      setRotation(value);
      if (t < 1) {
        spinRef.current = requestAnimationFrame(tick);
        return;
      }
      setSpinning(false);
      const chosen = wheelTeams[landIndex];
      persistPick(chosen, currentTarget).catch((err) => {
        setLocalError(err.message || 'Failed to save pick');
      });
    };
    spinRef.current = requestAnimationFrame(tick);
  }, [spinning, busy, started, target, remaining, persistPick]);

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
    try {
      await onPick(last.matchId, body);
      setLastLanded(null);
    } catch (err) {
      setLocalError(err.message || 'Undo failed');
    }
  }

  async function resetDraw() {
    if (spinning || busy) return;
    if (!window.confirm('Clear all Round of 16 teams from this draw?')) return;
    setLocalError('');
    setLastLanded(null);
    try {
      await onClearSlots();
      setStarted(false);
    } catch (err) {
      setLocalError(err.message || 'Reset failed');
    }
  }

  const progressRows = MATCH_NOS.map((matchNo, position) => {
    const a = history.find((h) => h.position === position && h.side === 'a');
    const b = history.find((h) => h.position === position && h.side === 'b');
    return { matchNo, a, b, position };
  });

  const canStart = poolIds.length >= 2 && poolIds.length <= 16;
  const drawComplete = started && !target;

  return (
    <div className="register-panel draw-wheel-panel">
      <h2>Wagon-wheel draw</h2>
      <p className="muted">
        Pick up to 16 registered teams, then spin one opponent at a time for M1 → M8 (Team A, then
        Team B). Each landing saves to the live bracket. Manual assign and random draw still work
        below.
      </p>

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
                  <span>{team.team_name}</span>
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
            </p>
            <div className="draw-wheel-canvas-wrap">
              <canvas ref={canvasRef} className="draw-wheel-canvas" aria-label="Draw wheel" />
            </div>
            {lastLanded && (
              <p className="draw-wheel-landed" role="status">
                {lastLanded.matchNo} {lastLanded.sideLabel}: <strong>{lastLanded.teamName}</strong>
              </p>
            )}
            <div className="admin-bracket-actions draw-wheel-controls">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || spinning || drawComplete || remaining.length === 0}
                onClick={spin}
              >
                {spinning ? 'Spinning…' : 'Spin'}
              </button>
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
    </div>
  );
}
