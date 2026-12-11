import {
  BRACKET_ROUNDS,
  ROUND_SIZES,
  nextSlot,
  loserSlot,
  optionalScore,
  optionalId,
  normalizeKickoff,
  shuffle,
  emptyBracketSlots,
} from './bracket.js';
import { MATCH_PLAN, planForSlot, SCHEDULE_NOTE, VENUE_NAME } from './matchPlan.js';

const STALE_VENUE_SQL = `(venue IS NULL OR TRIM(venue) = '' OR venue IN ('Doha', 'Manjappada Ground') OR venue LIKE 'Park House%')`;

const MATCH_SELECT = `
  SELECT
    m.id,
    m.round,
    m.position,
    m.match_no,
    m.team_a_id,
    m.team_b_id,
    m.score_a,
    m.score_b,
    m.pen_a,
    m.pen_b,
    m.winner_id,
    m.kickoff_at,
    m.slot_min,
    m.venue,
    ta.team_name AS team_a_name,
    ta.team_logo AS team_a_logo,
    tb.team_name AS team_b_name,
    tb.team_logo AS team_b_logo,
    tw.team_name AS winner_name,
    tw.team_logo AS winner_logo
  FROM bracket_matches m
  LEFT JOIN team_registrations ta ON ta.id = m.team_a_id
  LEFT JOIN team_registrations tb ON tb.id = m.team_b_id
  LEFT JOIN team_registrations tw ON tw.id = m.winner_id
`;

async function columnExists(db, table, column) {
  const { results } = await db.prepare(`PRAGMA table_info(${table})`).all();
  return (results || []).some((row) => row.name === column);
}

/** Create table via the Pages D1 binding when wrangler migration couldn't run. */
export async function ensureBracketSchema(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS bracket_matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        round TEXT NOT NULL CHECK (round IN ('R16', 'QF', 'SF', 'F')),
        position INTEGER NOT NULL,
        match_no TEXT NULL,
        team_a_id INTEGER NULL,
        team_b_id INTEGER NULL,
        score_a INTEGER NULL,
        score_b INTEGER NULL,
        winner_id INTEGER NULL,
        kickoff_at TEXT NULL,
        slot_min INTEGER NULL,
        venue TEXT NULL,
        updated_at TEXT DEFAULT (datetime('now')),
        UNIQUE (round, position)
      )`
    )
    .run();

  if (!(await columnExists(db, 'bracket_matches', 'match_no'))) {
    await db.prepare(`ALTER TABLE bracket_matches ADD COLUMN match_no TEXT NULL`).run();
  }
  if (!(await columnExists(db, 'bracket_matches', 'slot_min'))) {
    await db.prepare(`ALTER TABLE bracket_matches ADD COLUMN slot_min INTEGER NULL`).run();
  }
  if (!(await columnExists(db, 'bracket_matches', 'pen_a'))) {
    await db.prepare(`ALTER TABLE bracket_matches ADD COLUMN pen_a INTEGER NULL`).run();
  }
  if (!(await columnExists(db, 'bracket_matches', 'pen_b'))) {
    await db.prepare(`ALTER TABLE bracket_matches ADD COLUMN pen_b INTEGER NULL`).run();
  }

  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_bracket_matches_round
       ON bracket_matches(round, position)`
    )
    .run();
}

export async function ensureBracketSlots(db) {
  await ensureBracketSchema(db);
  const statements = [];
  for (const { round, position } of emptyBracketSlots()) {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO bracket_matches (round, position)
           VALUES (?, ?)`
        )
        .bind(round, position)
    );
  }

  // Pre-fill official plan times/slots/match numbers only when still empty (avoid pointless UPDATEs).
  for (const plan of MATCH_PLAN) {
    statements.push(
      db
        .prepare(
          `UPDATE bracket_matches
           SET
             match_no = ?,
             kickoff_at = COALESCE(kickoff_at, ?),
             slot_min = COALESCE(slot_min, ?),
             updated_at = datetime('now')
           WHERE round = ? AND position = ?
             AND (
               match_no IS NULL OR TRIM(match_no) = ''
               OR kickoff_at IS NULL OR TRIM(kickoff_at) = ''
               OR slot_min IS NULL
             )`
        )
        .bind(plan.match_no, plan.kickoff_at, plan.slot_min, plan.round, plan.position)
    );
  }

  // Align blank/legacy venues only when stale (admin-custom venues stick).
  statements.push(
    db
      .prepare(
        `UPDATE bracket_matches
         SET venue = ?, updated_at = datetime('now')
         WHERE ${STALE_VENUE_SQL}`
      )
      .bind(VENUE_NAME)
  );

  if (statements.length) {
    await db.batch(statements);
  }
}

/** Keep tournament.venue in sync with the public venue name. */
export async function ensureTournamentVenue(db) {
  await db
    .prepare(
      `UPDATE tournament
       SET venue = ?
       WHERE ${STALE_VENUE_SQL}`
    )
    .bind(VENUE_NAME)
    .run();
}

/**
 * Public reads must pass `{ ensure: false }` — ensureBracketSlots / ensureTournamentVenue
 * issue INSERT/UPDATE/CREATE on every call and burn the D1 free daily write quota.
 */
export async function listBracket(db, { ensure = false } = {}) {
  if (ensure) {
    await ensureBracketSlots(db);
    await ensureTournamentVenue(db);
  }
  const { results } = await db
    .prepare(`${MATCH_SELECT} ORDER BY
      CASE m.round
        WHEN 'R16' THEN 1
        WHEN 'QF' THEN 2
        WHEN 'SF' THEN 3
        WHEN 'F' THEN 4
      END,
      m.position ASC`)
    .all();

  return {
    rounds: BRACKET_ROUNDS,
    schedule_note: SCHEDULE_NOTE,
    matches: (results || []).map(serializeMatch),
  };
}

function serializeMatch(row) {
  const plan = planForSlot(row.round, row.position);
  return {
    id: row.id,
    round: row.round,
    position: row.position,
    match_no: row.match_no || plan?.match_no || null,
    team_a_id: row.team_a_id,
    team_b_id: row.team_b_id,
    score_a: row.score_a,
    score_b: row.score_b,
    pen_a: row.pen_a ?? null,
    pen_b: row.pen_b ?? null,
    winner_id: row.winner_id,
    kickoff_at: row.kickoff_at || plan?.kickoff_at || null,
    slot_min: row.slot_min != null ? row.slot_min : plan?.slot_min ?? null,
    venue: row.venue,
    round_label: plan?.round_label || null,
    subtitle: plan?.subtitle || null,
    feeder_a: plan?.feeder_a || null,
    feeder_b: plan?.feeder_b || null,
    feeder_kind: plan?.feeder_kind || 'winner',
    team_a: row.team_a_id
      ? { id: row.team_a_id, name: row.team_a_name, logo: row.team_a_logo }
      : null,
    team_b: row.team_b_id
      ? { id: row.team_b_id, name: row.team_b_name, logo: row.team_b_logo }
      : null,
    winner: row.winner_id
      ? { id: row.winner_id, name: row.winner_name, logo: row.winner_logo }
      : null,
  };
}

async function getMatch(db, id) {
  return db.prepare('SELECT * FROM bracket_matches WHERE id = ?').bind(id).first();
}

async function getMatchBySlot(db, round, position) {
  return db
    .prepare('SELECT * FROM bracket_matches WHERE round = ? AND position = ?')
    .bind(round, position)
    .first();
}

async function registrationExists(db, id) {
  if (!id) return true;
  const row = await db.prepare('SELECT id FROM team_registrations WHERE id = ?').bind(id).first();
  return Boolean(row);
}

/** Clear a team from a match side and cascade clear if that team was the winner / advanced. */
async function clearSideAndCascade(db, match, side, previousTeamId) {
  if (!previousTeamId) return;
  const otherId = side === 'a' ? match.team_b_id : match.team_a_id;
  const updates = [];
  if (match.winner_id === previousTeamId) {
    updates.push(['winner_id', null]);
  }
  if (side === 'a' && match.score_a != null) updates.push(['score_a', null]);
  if (side === 'b' && match.score_b != null) updates.push(['score_b', null]);

  for (const [col, val] of updates) {
    await db
      .prepare(`UPDATE bracket_matches SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(val, match.id)
      .run();
  }

  const destinations = [nextSlot(match.round, match.position), loserSlot(match.round, match.position)];
  for (const dest of destinations) {
    if (!dest) continue;
    const nextMatch = await getMatchBySlot(db, dest.round, dest.position);
    if (!nextMatch) continue;
    const nextSideCol = dest.side === 'a' ? 'team_a_id' : 'team_b_id';
    if (nextMatch[nextSideCol] === previousTeamId) {
      await db
        .prepare(
          `UPDATE bracket_matches SET ${nextSideCol} = NULL, updated_at = datetime('now') WHERE id = ?`
        )
        .bind(nextMatch.id)
        .run();
      const refreshed = await getMatch(db, nextMatch.id);
      await clearSideAndCascade(db, refreshed, dest.side, previousTeamId);
    }
  }

  // If neither side remains and scores were tied to removed team, also clear winner advancing further
  if (match.winner_id === previousTeamId || !otherId) {
    /* already handled via nextMatch clear */
  }
}

async function placeTeamInSlot(db, dest, teamId) {
  if (!dest || !teamId) return;
  const nextMatch = await getMatchBySlot(db, dest.round, dest.position);
  if (!nextMatch) return;

  const col = dest.side === 'a' ? 'team_a_id' : 'team_b_id';
  const previous = nextMatch[col];

  if (previous && previous !== teamId) {
    await db
      .prepare(
        `UPDATE bracket_matches SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .bind(teamId, nextMatch.id)
      .run();
    if (nextMatch.winner_id === previous) {
      await db
        .prepare(
          `UPDATE bracket_matches
           SET winner_id = NULL, score_a = NULL, score_b = NULL, pen_a = NULL, pen_b = NULL, updated_at = datetime('now')
           WHERE id = ?`
        )
        .bind(nextMatch.id)
        .run();
      const refreshed = await getMatch(db, nextMatch.id);
      const further = nextSlot(refreshed.round, refreshed.position);
      if (further) {
        const furtherMatch = await getMatchBySlot(db, further.round, further.position);
        if (furtherMatch) {
          const fCol = further.side === 'a' ? 'team_a_id' : 'team_b_id';
          if (furtherMatch[fCol] === previous) {
            await clearSideAndCascade(db, furtherMatch, further.side, previous);
          }
        }
      }
      const loseFurther = loserSlot(refreshed.round, refreshed.position);
      if (loseFurther) {
        const loseMatch = await getMatchBySlot(db, loseFurther.round, loseFurther.position);
        if (loseMatch) {
          const lCol = loseFurther.side === 'a' ? 'team_a_id' : 'team_b_id';
          if (loseMatch[lCol] === previous) {
            await clearSideAndCascade(db, loseMatch, loseFurther.side, previous);
          }
        }
      }
    } else if (nextMatch.score_a != null || nextMatch.score_b != null) {
      await db
        .prepare(
          `UPDATE bracket_matches
           SET score_a = NULL, score_b = NULL, pen_a = NULL, pen_b = NULL, winner_id = NULL, updated_at = datetime('now')
           WHERE id = ?`
        )
        .bind(nextMatch.id)
        .run();
    }
  } else if (previous !== teamId) {
    await db
      .prepare(
        `UPDATE bracket_matches SET ${col} = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .bind(teamId, nextMatch.id)
      .run();
  }
}

async function propagateWinner(db, match, winnerId) {
  const nxt = nextSlot(match.round, match.position);
  await placeTeamInSlot(db, nxt, winnerId);

  const lose = loserSlot(match.round, match.position);
  if (lose && winnerId) {
    const loserId =
      match.team_a_id === winnerId
        ? match.team_b_id
        : match.team_b_id === winnerId
          ? match.team_a_id
          : null;
    await placeTeamInSlot(db, lose, loserId);
  }
}

async function clearPropagatedWinner(db, match, previousWinnerId) {
  if (!previousWinnerId) return;
  const nxt = nextSlot(match.round, match.position);
  if (nxt) {
    const nextMatch = await getMatchBySlot(db, nxt.round, nxt.position);
    if (nextMatch) {
      const col = nxt.side === 'a' ? 'team_a_id' : 'team_b_id';
      if (nextMatch[col] === previousWinnerId) {
        await clearSideAndCascade(db, nextMatch, nxt.side, previousWinnerId);
      }
    }
  }

  const lose = loserSlot(match.round, match.position);
  if (lose) {
    const previousLoser =
      match.team_a_id === previousWinnerId
        ? match.team_b_id
        : match.team_b_id === previousWinnerId
          ? match.team_a_id
          : null;
    if (previousLoser) {
      const loseMatch = await getMatchBySlot(db, lose.round, lose.position);
      if (loseMatch) {
        const col = lose.side === 'a' ? 'team_a_id' : 'team_b_id';
        if (loseMatch[col] === previousLoser) {
          await clearSideAndCascade(db, loseMatch, lose.side, previousLoser);
        }
      }
    }
  }
}

export async function resetBracket(db) {
  await ensureBracketSlots(db);
  await db
    .prepare(
      `UPDATE bracket_matches
       SET team_a_id = NULL, team_b_id = NULL, score_a = NULL, score_b = NULL, pen_a = NULL, pen_b = NULL,
           winner_id = NULL, venue = NULL, updated_at = datetime('now')`
    )
    .run();
  // Re-apply official plan times/slots if any were cleared earlier.
  await ensureBracketSlots(db);
  return listBracket(db);
}

/**
 * Assign R16 teams. `slots` is an array of 8 items:
 * { position, team_a_id, team_b_id }
 * Clears later rounds.
 */
export async function assignRoundOf16(db, slots) {
  await ensureBracketSlots(db);

  if (!Array.isArray(slots) || slots.length !== 8) {
    const err = new Error('Exactly 8 Round of 16 slots are required');
    err.status = 400;
    throw err;
  }

  const used = new Set();
  const normalized = [];

  for (let position = 0; position < 8; position += 1) {
    const slot = slots.find((s) => Number(s.position) === position) || slots[position];
    if (!slot || Number(slot.position) !== position) {
      const err = new Error(`Missing Round of 16 slot at position ${position}`);
      err.status = 400;
      throw err;
    }
    const team_a_id = optionalId(slot.team_a_id);
    const team_b_id = optionalId(slot.team_b_id);
    if (team_a_id && team_b_id && team_a_id === team_b_id) {
      const err = new Error(`Slot ${position}: both sides cannot be the same team`);
      err.status = 400;
      throw err;
    }
    for (const id of [team_a_id, team_b_id]) {
      if (!id) continue;
      if (used.has(id)) {
        const err = new Error('Each team can only appear once in the Round of 16');
        err.status = 400;
        throw err;
      }
      used.add(id);
    }
    normalized.push({ position, team_a_id, team_b_id });
  }

  if (used.size > 16) {
    const err = new Error('At most 16 teams can fill the bracket');
    err.status = 400;
    throw err;
  }

  if (used.size) {
    const ids = [...used];
    const placeholders = ids.map(() => '?').join(',');
    const { results: found } = await db
      .prepare(`SELECT id FROM team_registrations WHERE id IN (${placeholders})`)
      .bind(...ids)
      .all();
    const foundIds = new Set((found || []).map((row) => Number(row.id)));
    for (const id of ids) {
      if (!foundIds.has(id)) {
        const err = new Error(`Registered team ${id} not found`);
        err.status = 400;
        throw err;
      }
    }
  }

  const statements = [
    db.prepare(
      `UPDATE bracket_matches
       SET team_a_id = NULL, team_b_id = NULL, score_a = NULL, score_b = NULL, pen_a = NULL, pen_b = NULL,
           winner_id = NULL, updated_at = datetime('now')
       WHERE round IN ('QF', 'SF', 'F')`
    ),
  ];
  for (const slot of normalized) {
    statements.push(
      db
        .prepare(
          `UPDATE bracket_matches
           SET team_a_id = ?, team_b_id = ?, score_a = NULL, score_b = NULL, pen_a = NULL, pen_b = NULL,
               winner_id = NULL, updated_at = datetime('now')
           WHERE round = 'R16' AND position = ?`
        )
        .bind(slot.team_a_id, slot.team_b_id, slot.position)
    );
  }
  await db.batch(statements);

  return listBracket(db, { ensure: false });
}

export async function randomDraw(db, teamIds) {
  let ids = (teamIds || []).map(optionalId).filter(Boolean);

  if (!ids.length) {
    const { results } = await db
      .prepare('SELECT id FROM team_registrations ORDER BY id ASC')
      .all();
    ids = (results || []).map((r) => r.id);
  }

  ids = [...new Set(ids)];
  if (ids.length < 16) {
    const err = new Error(`Need 16 registered teams for a full draw (have ${ids.length})`);
    err.status = 400;
    throw err;
  }
  if (ids.length > 16) {
    ids = shuffle(ids).slice(0, 16);
  } else {
    ids = shuffle(ids);
  }

  const slots = [];
  for (let position = 0; position < 8; position += 1) {
    slots.push({
      position,
      team_a_id: ids[position * 2],
      team_b_id: ids[position * 2 + 1],
    });
  }
  return assignRoundOf16(db, slots);
}

export async function updateBracketMatch(db, id, body) {
  await ensureBracketSlots(db);
  const match = await getMatch(db, id);
  if (!match) {
    const err = new Error('Bracket match not found');
    err.status = 404;
    throw err;
  }

  let team_a_id = match.team_a_id;
  let team_b_id = match.team_b_id;
  let score_a = match.score_a;
  let score_b = match.score_b;
  let winner_id = match.winner_id;
  let kickoff_at = match.kickoff_at;
  let slot_min = match.slot_min;
  let venue = match.venue;

  if ('team_a_id' in body) {
    const next = optionalId(body.team_a_id);
    if (!(await registrationExists(db, next))) {
      const err = new Error('team_a not found');
      err.status = 400;
      throw err;
    }
    if (next !== match.team_a_id) {
      await clearSideAndCascade(db, match, 'a', match.team_a_id);
      team_a_id = next;
      score_a = null;
      score_b = null;
      winner_id = null;
    }
  }

  if ('team_b_id' in body) {
    const refreshed = await getMatch(db, id);
    const next = optionalId(body.team_b_id);
    if (!(await registrationExists(db, next))) {
      const err = new Error('team_b not found');
      err.status = 400;
      throw err;
    }
    if (next !== refreshed.team_b_id) {
      await clearSideAndCascade(db, refreshed, 'b', refreshed.team_b_id);
      team_b_id = next;
      score_a = null;
      score_b = null;
      winner_id = null;
    }
  }

  if ('kickoff_at' in body) {
    if (body.kickoff_at === null || body.kickoff_at === '') {
      kickoff_at = null;
    } else {
      kickoff_at = normalizeKickoff(body.kickoff_at);
      if (!kickoff_at) {
        const err = new Error('kickoff_at must be YYYY-MM-DD HH:MM or YYYY-MM-DDTHH:MM');
        err.status = 400;
        throw err;
      }
    }
  }

  if ('venue' in body) {
    venue = body.venue == null || body.venue === '' ? null : String(body.venue).slice(0, 120);
  }

  if ('slot_min' in body) {
    if (body.slot_min === null || body.slot_min === '') slot_min = null;
    else {
      const n = Number(body.slot_min);
      if (!Number.isFinite(n) || n < 0) {
        const err = new Error('slot_min must be a non-negative number');
        err.status = 400;
        throw err;
      }
      slot_min = Math.floor(n);
    }
  }

  if ('score_a' in body) score_a = optionalScore(body.score_a);
  if ('score_b' in body) score_b = optionalScore(body.score_b);

  const before = await getMatch(db, id);
  const previousWinner = before.winner_id;
  const sidesChanged = team_a_id !== match.team_a_id || team_b_id !== match.team_b_id;
  let pen_a = sidesChanged ? null : before.pen_a ?? null;
  let pen_b = sidesChanged ? null : before.pen_b ?? null;
  if ('pen_a' in body) pen_a = optionalScore(body.pen_a);
  if ('pen_b' in body) pen_b = optionalScore(body.pen_b);

  if ('winner_id' in body) {
    winner_id = optionalId(body.winner_id);
  } else if ('score_a' in body || 'score_b' in body) {
    // Auto-pick winner from scores when both present and unequal
    if (score_a != null && score_b != null && score_a !== score_b) {
      const current = await getMatch(db, id);
      const a = 'team_a_id' in body ? team_a_id : current.team_a_id;
      const b = 'team_b_id' in body ? team_b_id : current.team_b_id;
      winner_id = score_a > score_b ? a : b;
    } else if (score_a != null && score_b != null && score_a === score_b) {
      // keep explicit winner if provided earlier; otherwise clear
      if (!('winner_id' in body)) winner_id = previousWinner;
    }
  }

  const current = await getMatch(db, id);
  team_a_id = 'team_a_id' in body ? team_a_id : current.team_a_id;
  team_b_id = 'team_b_id' in body ? team_b_id : current.team_b_id;

  if (winner_id && winner_id !== team_a_id && winner_id !== team_b_id) {
    const err = new Error('Winner must be one of the two teams in the match');
    err.status = 400;
    throw err;
  }

  if (team_a_id && team_b_id && team_a_id === team_b_id) {
    const err = new Error('Both sides cannot be the same team');
    err.status = 400;
    throw err;
  }

  await db
    .prepare(
      `UPDATE bracket_matches
       SET team_a_id = ?, team_b_id = ?, score_a = ?, score_b = ?, pen_a = ?, pen_b = ?,
           winner_id = ?, kickoff_at = ?, slot_min = ?, venue = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(team_a_id, team_b_id, score_a, score_b, pen_a, pen_b, winner_id, kickoff_at, slot_min, venue, id)
    .run();

  const updated = await getMatch(db, id);

  if (previousWinner && previousWinner !== updated.winner_id) {
    // Use pre-update sides so the previous loser can be cleared from M15.
    await clearPropagatedWinner(db, match, previousWinner);
  }
  if (updated.winner_id) {
    await propagateWinner(db, updated, updated.winner_id);
  }

  return listBracket(db);
}

export { ROUND_SIZES, BRACKET_ROUNDS };
