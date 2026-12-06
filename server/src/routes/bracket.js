import { Router } from 'express';
import crypto from 'crypto';
import { query } from '../db/pool.js';

const publicRouter = Router();
const adminRouter = Router();

const BRACKET_ROUNDS = ['R16', 'QF', 'SF', 'F'];
const ROUND_SIZES = { R16: 8, QF: 4, SF: 2, F: 2 }; // F0 Final, F1 Losers Final

function nextSlot(round, position) {
  if (round === 'R16') {
    return { round: 'QF', position: Math.floor(position / 2), side: position % 2 === 0 ? 'a' : 'b' };
  }
  if (round === 'QF') {
    return { round: 'SF', position: Math.floor(position / 2), side: position % 2 === 0 ? 'a' : 'b' };
  }
  if (round === 'SF') {
    return { round: 'F', position: 0, side: position % 2 === 0 ? 'a' : 'b' };
  }
  return null;
}

function loserSlot(round, position) {
  if (round === 'SF') {
    return { round: 'F', position: 1, side: position % 2 === 0 ? 'a' : 'b' };
  }
  return null;
}

function optionalScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

function optionalId(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeKickoff(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim().replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return null;
}

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function hmacHex(secret, data) {
  return crypto.createHmac('sha256', secret).update(data).digest('hex');
}

function verifyAdminToken(secret, token) {
  if (!secret || !token) return false;
  if (token === secret) return true;
  const parts = String(token).split('.');
  if (parts.length !== 3 || parts[0] !== 'admin') return false;
  const exp = Number(parts[1]);
  const signature = parts[2];
  if (!exp || Date.now() > exp) return false;
  return hmacHex(secret, `admin.${exp}`) === signature;
}

function requireAdmin(req, res) {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) {
    res.status(503).json({ error: 'Admin is not configured' });
    return false;
  }
  const header = req.headers.authorization || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!verifyAdminToken(secret, token)) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

async function ensureSlots() {
  for (const round of BRACKET_ROUNDS) {
    for (let position = 0; position < ROUND_SIZES[round]; position += 1) {
      await query(
        `INSERT IGNORE INTO bracket_matches (round, position) VALUES (:round, :position)`,
        { round, position }
      );
    }
  }
}

function serializeMatch(row) {
  return {
    id: row.id,
    round: row.round,
    position: row.position,
    team_a_id: row.team_a_id,
    team_b_id: row.team_b_id,
    score_a: row.score_a,
    score_b: row.score_b,
    winner_id: row.winner_id,
    kickoff_at: row.kickoff_at,
    venue: row.venue,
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

async function listBracket() {
  await ensureSlots();
  const rows = await query(
    `SELECT
       m.id, m.round, m.position, m.team_a_id, m.team_b_id,
       m.score_a, m.score_b, m.winner_id, m.kickoff_at, m.venue,
       ta.team_name AS team_a_name, ta.team_logo AS team_a_logo,
       tb.team_name AS team_b_name, tb.team_logo AS team_b_logo,
       tw.team_name AS winner_name, tw.team_logo AS winner_logo
     FROM bracket_matches m
     LEFT JOIN team_registrations ta ON ta.id = m.team_a_id
     LEFT JOIN team_registrations tb ON tb.id = m.team_b_id
     LEFT JOIN team_registrations tw ON tw.id = m.winner_id
     ORDER BY FIELD(m.round, 'R16', 'QF', 'SF', 'F'), m.position ASC`
  );
  return { rounds: BRACKET_ROUNDS, matches: rows.map(serializeMatch) };
}

async function getMatch(id) {
  const rows = await query(`SELECT * FROM bracket_matches WHERE id = :id`, { id });
  return rows[0] || null;
}

async function getMatchBySlot(round, position) {
  const rows = await query(
    `SELECT * FROM bracket_matches WHERE round = :round AND position = :position`,
    { round, position }
  );
  return rows[0] || null;
}

async function registrationExists(id) {
  if (!id) return true;
  const rows = await query(`SELECT id FROM team_registrations WHERE id = :id`, { id });
  return Boolean(rows[0]);
}

async function clearSideAndCascade(match, side, previousTeamId) {
  if (!previousTeamId) return;
  if (match.winner_id === previousTeamId) {
    await query(
      `UPDATE bracket_matches SET winner_id = NULL, score_a = NULL, score_b = NULL WHERE id = :id`,
      { id: match.id }
    );
  }
  for (const dest of [nextSlot(match.round, match.position), loserSlot(match.round, match.position)]) {
    if (!dest) continue;
    const nextMatch = await getMatchBySlot(dest.round, dest.position);
    if (!nextMatch) continue;
    const col = dest.side === 'a' ? 'team_a_id' : 'team_b_id';
    if (nextMatch[col] === previousTeamId) {
      await query(`UPDATE bracket_matches SET \`${col}\` = NULL WHERE id = :id`, { id: nextMatch.id });
      const refreshed = await getMatch(nextMatch.id);
      await clearSideAndCascade(refreshed, dest.side, previousTeamId);
    }
  }
}

async function placeTeamInSlot(dest, teamId) {
  if (!dest || !teamId) return;
  const nextMatch = await getMatchBySlot(dest.round, dest.position);
  if (!nextMatch) return;
  const col = dest.side === 'a' ? 'team_a_id' : 'team_b_id';
  const previous = nextMatch[col];
  await query(`UPDATE bracket_matches SET \`${col}\` = :teamId WHERE id = :id`, {
    teamId,
    id: nextMatch.id,
  });
  if (previous && previous !== teamId) {
    await query(
      `UPDATE bracket_matches SET score_a = NULL, score_b = NULL, winner_id = NULL WHERE id = :id`,
      { id: nextMatch.id }
    );
    for (const further of [nextSlot(nextMatch.round, nextMatch.position), loserSlot(nextMatch.round, nextMatch.position)]) {
      if (!further) continue;
      const furtherMatch = await getMatchBySlot(further.round, further.position);
      if (!furtherMatch) continue;
      const fCol = further.side === 'a' ? 'team_a_id' : 'team_b_id';
      if (furtherMatch[fCol] === previous) {
        await clearSideAndCascade(furtherMatch, further.side, previous);
      }
    }
  }
}

async function propagateWinner(match, winnerId) {
  await placeTeamInSlot(nextSlot(match.round, match.position), winnerId);
  const lose = loserSlot(match.round, match.position);
  if (lose && winnerId) {
    const loserId =
      match.team_a_id === winnerId
        ? match.team_b_id
        : match.team_b_id === winnerId
          ? match.team_a_id
          : null;
    await placeTeamInSlot(lose, loserId);
  }
}

async function clearPropagatedWinner(match, previousWinnerId) {
  if (!previousWinnerId) return;
  const nxt = nextSlot(match.round, match.position);
  if (nxt) {
    const nextMatch = await getMatchBySlot(nxt.round, nxt.position);
    if (nextMatch) {
      const col = nxt.side === 'a' ? 'team_a_id' : 'team_b_id';
      if (nextMatch[col] === previousWinnerId) {
        await clearSideAndCascade(nextMatch, nxt.side, previousWinnerId);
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
      const loseMatch = await getMatchBySlot(lose.round, lose.position);
      if (loseMatch) {
        const col = lose.side === 'a' ? 'team_a_id' : 'team_b_id';
        if (loseMatch[col] === previousLoser) {
          await clearSideAndCascade(loseMatch, lose.side, previousLoser);
        }
      }
    }
  }
}

async function assignRoundOf16(slots) {
  await ensureSlots();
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
    for (const tid of [team_a_id, team_b_id]) {
      if (!tid) continue;
      if (used.has(tid)) {
        const err = new Error('Each team can only appear once in the Round of 16');
        err.status = 400;
        throw err;
      }
      used.add(tid);
      if (!(await registrationExists(tid))) {
        const err = new Error(`Registered team ${tid} not found`);
        err.status = 400;
        throw err;
      }
    }
    normalized.push({ position, team_a_id, team_b_id });
  }

  await query(
    `UPDATE bracket_matches
     SET team_a_id = NULL, team_b_id = NULL, score_a = NULL, score_b = NULL, winner_id = NULL
     WHERE round IN ('QF', 'SF', 'F')`
  );

  for (const slot of normalized) {
    await query(
      `UPDATE bracket_matches
       SET team_a_id = :team_a_id, team_b_id = :team_b_id,
           score_a = NULL, score_b = NULL, winner_id = NULL
       WHERE round = 'R16' AND position = :position`,
      slot
    );
  }
  return listBracket();
}

publicRouter.get('/', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.json(await listBracket());
  } catch (err) {
    if (String(err.message || '').includes('bracket_matches')) {
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.json({ rounds: BRACKET_ROUNDS, matches: [] });
    }
    next(err);
  }
});

publicRouter.get('/version', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
    const rows = await query(
      `SELECT id, team_a_id, team_b_id, score_a, score_b, winner_id, updated_at
       FROM bracket_matches
       ORDER BY id ASC`
    );
    const version = (rows || [])
      .map(
        (m) =>
          `${m.id}:${m.team_a_id ?? ''}:${m.team_b_id ?? ''}:${m.score_a ?? ''}:${m.score_b ?? ''}:${m.winner_id ?? ''}:${m.updated_at ?? ''}`
      )
      .join('|');
    res.json({ version });
  } catch (err) {
    if (String(err.message || '').includes('bracket_matches')) {
      return res.json({ version: '' });
    }
    next(err);
  }
});

adminRouter.post('/draw', async (req, res, next) => {
  try {
    if (!requireAdmin(req, res)) return;
    let ids = (req.body?.team_ids || []).map(optionalId).filter(Boolean);
    if (!ids.length) {
      const rows = await query(`SELECT id FROM team_registrations ORDER BY id ASC`);
      ids = rows.map((r) => r.id);
    }
    ids = [...new Set(ids)];
    if (ids.length < 16) {
      return res.status(400).json({
        error: `Need 16 registered teams for a full draw (have ${ids.length})`,
      });
    }
    ids = shuffle(ids).slice(0, 16);
    const slots = [];
    for (let position = 0; position < 8; position += 1) {
      slots.push({
        position,
        team_a_id: ids[position * 2],
        team_b_id: ids[position * 2 + 1],
      });
    }
    res.json(await assignRoundOf16(slots));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

adminRouter.put('/assign', async (req, res, next) => {
  try {
    if (!requireAdmin(req, res)) return;
    res.json(await assignRoundOf16(req.body?.slots));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

adminRouter.post('/reset', async (req, res, next) => {
  try {
    if (!requireAdmin(req, res)) return;
    await ensureSlots();
    await query(
      `UPDATE bracket_matches
       SET team_a_id = NULL, team_b_id = NULL, score_a = NULL, score_b = NULL,
           winner_id = NULL, kickoff_at = NULL, venue = NULL`
    );
    res.json(await listBracket());
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/matches/:id', async (req, res, next) => {
  try {
    if (!requireAdmin(req, res)) return;
    const id = Number(req.params.id);
    const body = req.body || {};
    const match = await getMatch(id);
    if (!match) return res.status(404).json({ error: 'Bracket match not found' });

    let team_a_id = match.team_a_id;
    let team_b_id = match.team_b_id;
    let score_a = match.score_a;
    let score_b = match.score_b;
    let winner_id = match.winner_id;
    let kickoff_at = match.kickoff_at;
    let venue = match.venue;
    const previousWinner = match.winner_id;

    if ('team_a_id' in body) {
      const next = optionalId(body.team_a_id);
      if (!(await registrationExists(next))) {
        return res.status(400).json({ error: 'team_a not found' });
      }
      if (next !== match.team_a_id) {
        await clearSideAndCascade(match, 'a', match.team_a_id);
        team_a_id = next;
        score_a = null;
        score_b = null;
        winner_id = null;
      }
    }
    if ('team_b_id' in body) {
      const current = await getMatch(id);
      const next = optionalId(body.team_b_id);
      if (!(await registrationExists(next))) {
        return res.status(400).json({ error: 'team_b not found' });
      }
      if (next !== current.team_b_id) {
        await clearSideAndCascade(current, 'b', current.team_b_id);
        team_b_id = next;
        score_a = null;
        score_b = null;
        winner_id = null;
      }
    }
    if ('kickoff_at' in body) {
      if (body.kickoff_at === null || body.kickoff_at === '') kickoff_at = null;
      else {
        kickoff_at = normalizeKickoff(body.kickoff_at);
        if (!kickoff_at) {
          return res.status(400).json({ error: 'kickoff_at must be YYYY-MM-DD HH:MM' });
        }
      }
    }
    if ('venue' in body) {
      venue = body.venue == null || body.venue === '' ? null : String(body.venue).slice(0, 120);
    }
    if ('score_a' in body) score_a = optionalScore(body.score_a);
    if ('score_b' in body) score_b = optionalScore(body.score_b);

    const current = await getMatch(id);
    team_a_id = 'team_a_id' in body ? team_a_id : current.team_a_id;
    team_b_id = 'team_b_id' in body ? team_b_id : current.team_b_id;

    if ('winner_id' in body) {
      winner_id = optionalId(body.winner_id);
    } else if (('score_a' in body || 'score_b' in body) && score_a != null && score_b != null) {
      if (score_a !== score_b) winner_id = score_a > score_b ? team_a_id : team_b_id;
    }

    if (winner_id && winner_id !== team_a_id && winner_id !== team_b_id) {
      return res.status(400).json({ error: 'Winner must be one of the two teams in the match' });
    }
    if (team_a_id && team_b_id && team_a_id === team_b_id) {
      return res.status(400).json({ error: 'Both sides cannot be the same team' });
    }

    await query(
      `UPDATE bracket_matches
       SET team_a_id = :team_a_id, team_b_id = :team_b_id,
           score_a = :score_a, score_b = :score_b, winner_id = :winner_id,
           kickoff_at = :kickoff_at, venue = :venue
       WHERE id = :id`,
      { id, team_a_id, team_b_id, score_a, score_b, winner_id, kickoff_at, venue }
    );

    const updated = await getMatch(id);
    if (previousWinner && previousWinner !== updated.winner_id) {
      await clearPropagatedWinner(match, previousWinner);
    }
    if (updated.winner_id) {
      await propagateWinner(updated, updated.winner_id);
    }
    res.json(await listBracket());
  } catch (err) {
    next(err);
  }
});

export { publicRouter as bracketPublicRouter, adminRouter as bracketAdminRouter };
