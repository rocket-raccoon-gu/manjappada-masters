import { Hono } from 'hono';
import { handle } from 'hono/cloudflare-pages';
import {
  createAdminToken,
  createTeamToken,
  requireAdmin,
  requireTeam,
  getSetting,
  setSetting,
  hashPassword,
  verifyPassword,
  normalizeUsername,
} from '../_lib/auth.js';
import {
  digitsOnly,
  normalizeQatarMobile,
  validatePlayerFields,
  validateTeamMobiles,
} from '../_lib/validation.js';
import {
  listBracket,
  assignRoundOf16,
  randomDraw,
  updateBracketMatch,
  resetBracket,
} from '../_lib/bracketService.js';

const MAX_PLAYERS = 12;
const MAX_TEAMS = 17;

const MATCH_STATUSES = ['scheduled', 'live', 'finished', 'postponed'];

async function countTeamRegistrations(db) {
  const row = await db.prepare('SELECT COUNT(*) AS count FROM team_registrations').first();
  return Number(row?.count || 0);
}

async function getRegistrationStatus(db) {
  const value = await getSetting(db, 'registration_open', '1');
  const registration_open = value !== '0';
  const teams_registered = await countTeamRegistrations(db);
  const at_capacity = teams_registered >= MAX_TEAMS;
  return {
    registration_open,
    teams_registered,
    max_teams: MAX_TEAMS,
    at_capacity,
    // Capacity always wins over a stale open flag.
    accepting_registrations: registration_open && !at_capacity,
  };
}

function shortNameFrom(name) {
  const letters = String(name || '').replace(/[^A-Za-z0-9]/g, '');
  return (letters.slice(0, 3) || 'TM').toUpperCase();
}

function normalizeKickoff(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim().replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return null;
}

async function getTournamentId(db) {
  const row = await db.prepare('SELECT id FROM tournament ORDER BY id DESC LIMIT 1').first();
  if (row) return row.id;
  const created = await db
    .prepare(
      `INSERT INTO tournament (name, season, venue, start_date, end_date, status)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind("Masters 7's Football Cup", '2026', 'Mesaimeer Sports Club', '2026-01-01', '2026-12-31', 'live')
    .run();
  return created.meta.last_row_id;
}

async function resolveClubTeamId(db, { team_id, registration_id }) {
  if (team_id) {
    const team = await db.prepare('SELECT id FROM teams WHERE id = ?').bind(Number(team_id)).first();
    if (!team) {
      const err = new Error('Team not found');
      err.status = 400;
      throw err;
    }
    return team.id;
  }

  if (registration_id) {
    const reg = await db
      .prepare('SELECT id, team_name FROM team_registrations WHERE id = ?')
      .bind(Number(registration_id))
      .first();
    if (!reg) {
      const err = new Error('Registered team not found');
      err.status = 400;
      throw err;
    }
    const existing = await db.prepare('SELECT id FROM teams WHERE name = ?').bind(reg.team_name).first();
    if (existing) return existing.id;
    const result = await db
      .prepare(
        `INSERT INTO teams (name, short_name, city, primary_color, secondary_color)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(reg.team_name, shortNameFrom(reg.team_name), 'Doha', '#00299c', '#f3d117')
      .run();
    return result.meta.last_row_id;
  }

  const err = new Error('Home and away teams are required');
  err.status = 400;
  throw err;
}

function optionalScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const app = new Hono().basePath('/api');

app.onError((err, c) => {
  console.error(err);
  const raw = String(err?.message || '');
  // Never leak D1 quota / internal driver text to visitors.
  if (/D1_ERROR|exceeded D1|free tier|row write limit|row read limit/i.test(raw)) {
    return c.json({ error: 'Service temporarily busy. Please try again shortly.' }, 503);
  }
  return c.json({ error: raw || 'Internal server error' }, 500);
});

app.get('/settings', async (c) => {
  try {
    return c.json(await getRegistrationStatus(c.env.DB));
  } catch {
    return c.json({
      registration_open: false,
      teams_registered: 0,
      max_teams: MAX_TEAMS,
      at_capacity: false,
      accepting_registrations: false,
    });
  }
});

app.get('/health', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1 AS ok').first();
    return c.json({ ok: true, service: 'manjappada-masters-api', db: 'up' });
  } catch (err) {
    return c.json(
      { ok: false, service: 'manjappada-masters-api', db: 'down', error: err.message },
      503
    );
  }
});

app.get('/tournament', async (c) => {
  // Read-only — do not sync venue here (D1 writes belong on admin/migration paths only).
  const row = await c.env.DB.prepare(
    `SELECT id, name, season, venue, start_date, end_date, status
     FROM tournament
     ORDER BY id DESC
     LIMIT 1`
  ).first();
  return c.json(row || null);
});

app.get('/teams', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, short_name, city, primary_color, secondary_color, coach, founded_year
     FROM teams
     ORDER BY name ASC`
  ).all();
  return c.json(results);
});

app.get('/teams/:id', async (c) => {
  const id = c.req.param('id');
  const team = await c.env.DB.prepare(
    `SELECT id, name, short_name, city, primary_color, secondary_color, coach, founded_year
     FROM teams WHERE id = ?`
  )
    .bind(id)
    .first();

  if (!team) {
    return c.json({ error: 'Team not found' }, 404);
  }

  const { results: players } = await c.env.DB.prepare(
    `SELECT id, name, jersey_number, position, age
     FROM players WHERE team_id = ?
     ORDER BY jersey_number ASC`
  )
    .bind(id)
    .all();

  return c.json({ ...team, players });
});

app.post('/teams', async (c) => {
  const body = await c.req.json();
  const {
    name,
    short_name,
    city,
    primary_color = '#00299c',
    secondary_color = '#f3d117',
    coach = null,
    founded_year = null,
  } = body;

  if (!name || !short_name || !city) {
    return c.json({ error: 'name, short_name, and city are required' }, 400);
  }

  const result = await c.env.DB.prepare(
    `INSERT INTO teams (name, short_name, city, primary_color, secondary_color, coach, founded_year)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(name, short_name, city, primary_color, secondary_color, coach, founded_year)
    .run();

  return c.json({ id: result.meta.last_row_id, name, short_name, city }, 201);
});

app.get('/matches', async (c) => {
  const status = c.req.query('status');
  const matchday = c.req.query('matchday');
  const filters = [];
  const params = [];

  if (status) {
    filters.push('m.status = ?');
    params.push(status);
  }
  if (matchday) {
    filters.push('m.matchday = ?');
    params.push(Number(matchday));
  }

  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const statement = c.env.DB.prepare(
    `SELECT
       m.id,
       m.matchday,
       m.kickoff_at,
       m.venue,
       m.status,
       m.home_score,
       m.away_score,
       ht.id AS home_team_id,
       ht.name AS home_team,
       ht.short_name AS home_short,
       ht.primary_color AS home_color,
       at.id AS away_team_id,
       at.name AS away_team,
       at.short_name AS away_short,
       at.primary_color AS away_color
     FROM matches m
     JOIN teams ht ON ht.id = m.home_team_id
     JOIN teams at ON at.id = m.away_team_id
     ${where}
     ORDER BY m.kickoff_at ASC`
  );

  const { results } = params.length ? await statement.bind(...params).all() : await statement.all();
  return c.json(results);
});

app.get('/matches/:id', async (c) => {
  const id = c.req.param('id');
  const match = await c.env.DB.prepare(
    `SELECT
       m.id,
       m.matchday,
       m.kickoff_at,
       m.venue,
       m.status,
       m.home_score,
       m.away_score,
       ht.id AS home_team_id,
       ht.name AS home_team,
       ht.short_name AS home_short,
       at.id AS away_team_id,
       at.name AS away_team,
       at.short_name AS away_short
     FROM matches m
     JOIN teams ht ON ht.id = m.home_team_id
     JOIN teams at ON at.id = m.away_team_id
     WHERE m.id = ?`
  )
    .bind(id)
    .first();

  if (!match) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const { results: goals } = await c.env.DB.prepare(
    `SELECT g.id, g.minute, g.is_own_goal, g.is_penalty,
            p.name AS player_name, t.name AS team_name, t.id AS team_id
     FROM goals g
     JOIN players p ON p.id = g.player_id
     JOIN teams t ON t.id = g.team_id
     WHERE g.match_id = ?
     ORDER BY g.minute ASC`
  )
    .bind(id)
    .all();

  return c.json({ ...match, goals });
});

app.patch('/matches/:id/score', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const body = await c.req.json();
  const { home_score, away_score, status = 'finished' } = body;

  if (home_score == null || away_score == null) {
    return c.json({ error: 'home_score and away_score are required' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE matches
     SET home_score = ?,
         away_score = ?,
         status = ?
     WHERE id = ?`
  )
    .bind(home_score, away_score, status, id)
    .run();

  return c.json({ ok: true });
});

app.get('/standings', async (c) => {
  const { results: rows } = await c.env.DB.prepare(
    `SELECT * FROM (
       SELECT
         t.id,
         t.name,
         t.short_name,
         t.primary_color,
         COALESCE(SUM(
           CASE
             WHEN m.status = 'finished' AND m.home_team_id = t.id AND m.home_score > m.away_score THEN 3
             WHEN m.status = 'finished' AND m.away_team_id = t.id AND m.away_score > m.home_score THEN 3
             WHEN m.status = 'finished' AND (
               (m.home_team_id = t.id OR m.away_team_id = t.id) AND m.home_score = m.away_score
             ) THEN 1
             ELSE 0
           END
         ), 0) AS points,
         COALESCE(SUM(
           CASE WHEN m.status = 'finished' AND (m.home_team_id = t.id OR m.away_team_id = t.id) THEN 1 ELSE 0 END
         ), 0) AS played,
         COALESCE(SUM(
           CASE
             WHEN m.status = 'finished' AND m.home_team_id = t.id AND m.home_score > m.away_score THEN 1
             WHEN m.status = 'finished' AND m.away_team_id = t.id AND m.away_score > m.home_score THEN 1
             ELSE 0
           END
         ), 0) AS won,
         COALESCE(SUM(
           CASE
             WHEN m.status = 'finished' AND (m.home_team_id = t.id OR m.away_team_id = t.id)
                  AND m.home_score = m.away_score THEN 1
             ELSE 0
           END
         ), 0) AS drawn,
         COALESCE(SUM(
           CASE
             WHEN m.status = 'finished' AND m.home_team_id = t.id AND m.home_score < m.away_score THEN 1
             WHEN m.status = 'finished' AND m.away_team_id = t.id AND m.away_score < m.home_score THEN 1
             ELSE 0
           END
         ), 0) AS lost,
         COALESCE(SUM(
           CASE
             WHEN m.status = 'finished' AND m.home_team_id = t.id THEN m.home_score
             WHEN m.status = 'finished' AND m.away_team_id = t.id THEN m.away_score
             ELSE 0
           END
         ), 0) AS goals_for,
         COALESCE(SUM(
           CASE
             WHEN m.status = 'finished' AND m.home_team_id = t.id THEN m.away_score
             WHEN m.status = 'finished' AND m.away_team_id = t.id THEN m.home_score
             ELSE 0
           END
         ), 0) AS goals_against
       FROM teams t
       LEFT JOIN matches m
         ON (m.home_team_id = t.id OR m.away_team_id = t.id)
       GROUP BY t.id, t.name, t.short_name, t.primary_color
     ) AS standings
     ORDER BY points DESC, (goals_for - goals_against) DESC, goals_for DESC, name ASC`
  ).all();

  const standings = rows.map((row, index) => ({
    position: index + 1,
    ...row,
    points: Number(row.points),
    played: Number(row.played),
    won: Number(row.won),
    drawn: Number(row.drawn),
    lost: Number(row.lost),
    goals_for: Number(row.goals_for),
    goals_against: Number(row.goals_against),
    goal_difference: Number(row.goals_for) - Number(row.goals_against),
  }));

  return c.json(standings);
});

app.get('/players/scorers', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT
       p.id,
       p.name,
       p.jersey_number,
       t.id AS team_id,
       t.name AS team_name,
       t.short_name AS team_short,
       COUNT(*) AS goals
     FROM goals g
     JOIN players p ON p.id = g.player_id
     JOIN teams t ON t.id = g.team_id
     WHERE g.is_own_goal = 0
     GROUP BY p.id, p.name, p.jersey_number, t.id, t.name, t.short_name
     ORDER BY goals DESC, p.name ASC
     LIMIT 10`
  ).all();

  return c.json(results.map((s) => ({ ...s, goals: Number(s.goals) })));
});

app.get('/registrations', async (c) => {
  // Public list: never expose manager/captain mobiles (admin + team portal keep them).
  const { results } = await c.env.DB.prepare(
    `SELECT
       r.id,
       r.team_name,
       r.manager_name,
       r.captain_name,
       r.team_logo,
       r.created_at,
       (
         SELECT COUNT(*) FROM registration_players p WHERE p.registration_id = r.id
       ) AS player_count
     FROM team_registrations r
     ORDER BY r.id DESC`
  ).all();
  return c.json(
    results.map((row) => ({
      ...row,
      player_count: Number(row.player_count),
    }))
  );
});

app.get('/registrations/:id', async (c) => {
  const id = c.req.param('id');
  // Public detail: names + logo only — mobiles stay off the public network response.
  const registration = await c.env.DB.prepare(
    `SELECT id, team_name, manager_name, captain_name, team_logo, created_at
     FROM team_registrations WHERE id = ?`
  )
    .bind(id)
    .first();

  if (!registration) {
    return c.json({ error: 'Registration not found' }, 404);
  }

  const { results: players } = await c.env.DB.prepare(
    `SELECT id, player_name, dob, position, sort_order
     FROM registration_players
     WHERE registration_id = ?
     ORDER BY sort_order ASC, id ASC`
  )
    .bind(id)
    .all();

  return c.json({ ...registration, players });
});

app.post('/registrations', async (c) => {
  const status = await getRegistrationStatus(c.env.DB);
  if (status.at_capacity) {
    if (status.registration_open) {
      await setSetting(c.env.DB, 'registration_open', '0');
    }
    return c.json(
      { error: `Registration is closed — maximum of ${MAX_TEAMS} teams reached` },
      403
    );
  }
  if (!status.registration_open) {
    return c.json({ error: 'Registration is closed' }, 403);
  }
  const body = await c.req.json();
  const {
    team_name,
    manager_name,
    contact_number,
    email,
    captain_name,
    captain_mobile,
    captain_email = null,
    team_logo = null,
    payment_receipt = null,
    password = null,
    accepted_rules = false,
  } = body;

  if (!accepted_rules) {
    return c.json({ error: 'You must agree to the Rules & Regulations to register' }, 400);
  }

  if (
    !team_name ||
    !manager_name ||
    !contact_number ||
    !email ||
    !captain_name ||
    !captain_mobile ||
    !captain_email
  ) {
    return c.json(
      {
        error:
          'team_name, manager details, and captain details (name, mobile, email) are required',
      },
      400
    );
  }

  if (!payment_receipt) {
    return c.json({ error: 'Payment receipt screenshot is required' }, 400);
  }
  if (typeof payment_receipt !== 'string' || !payment_receipt.startsWith('data:image/')) {
    return c.json({ error: 'Payment receipt must be an image upload' }, 400);
  }
  // Keep D1/request payloads safe (~700KB string ≈ ~500KB image)
  if (payment_receipt.length > 700_000) {
    return c.json(
      { error: 'Payment receipt is too large. Please upload a smaller JPG/PNG screenshot.' },
      400
    );
  }
  if (team_logo && typeof team_logo === 'string' && team_logo.length > 500_000) {
    return c.json({ error: 'Team logo is too large. Please upload a smaller image.' }, 400);
  }

  if (!password || String(password).length < 6) {
    return c.json({ error: 'Password must be at least 6 characters' }, 400);
  }

  const mobileError = validateTeamMobiles({ contact_number, captain_mobile });
  if (mobileError) {
    return c.json({ error: mobileError }, 400);
  }

  const username = normalizeUsername(team_name);
  if (!username) {
    return c.json({ error: 'Team name is required for username' }, 400);
  }

  const existing = await c.env.DB.prepare(
    'SELECT id FROM team_registrations WHERE lower(trim(team_name)) = ? OR username = ? LIMIT 1'
  )
    .bind(username, username)
    .first();
  if (existing) {
    return c.json({ error: 'A team with this name is already registered' }, 409);
  }

  const password_hash = await hashPassword(String(password));
  const managerMobile = normalizeQatarMobile(contact_number);
  const captainMobile = normalizeQatarMobile(captain_mobile);

  let insertTeam;
  try {
    insertTeam = await c.env.DB.prepare(
      `INSERT INTO team_registrations
        (team_name, manager_name, contact_number, email, captain_name, captain_mobile, captain_email,
         team_logo, username, password_hash, payment_receipt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        team_name.trim(),
        manager_name,
        managerMobile,
        email,
        captain_name,
        captainMobile,
        captain_email,
        team_logo,
        username,
        password_hash,
        payment_receipt
      )
      .run();
  } catch (err) {
    const message = String(err?.message || err);
    if (/too large|max.*size|length|SQLITE_TOOBIG|payload/i.test(message)) {
      return c.json(
        { error: 'Upload is too large. Please use a smaller payment receipt screenshot.' },
        400
      );
    }
    return c.json({ error: 'Could not save registration. Please try again.' }, 500);
  }

  const registrationId = insertTeam.meta.last_row_id;
  const teams_registered = await countTeamRegistrations(c.env.DB);
  let registration_open = true;
  if (teams_registered >= MAX_TEAMS) {
    await setSetting(c.env.DB, 'registration_open', '0');
    registration_open = false;
  }

  return c.json(
    {
      id: registrationId,
      ok: true,
      username,
      teams_registered,
      max_teams: MAX_TEAMS,
      registration_open,
      accepting_registrations: registration_open && teams_registered < MAX_TEAMS,
      message: 'Team registered. Log in with your team name and password to add players.',
    },
    201
  );
});

app.post('/team/login', async (c) => {
  const secret = c.env.ADMIN_PASSWORD;
  if (!secret) {
    return c.json({ error: 'Team auth is not configured' }, 503);
  }
  const { username, password } = await c.req.json();
  const normalized = normalizeUsername(username);
  if (!normalized || !password) {
    return c.json({ error: 'Team name and password are required' }, 400);
  }

  const team = await c.env.DB.prepare(
    `SELECT id, team_name, username, password_hash
     FROM team_registrations
     WHERE username = ? OR lower(trim(team_name)) = ?
     LIMIT 1`
  )
    .bind(normalized, normalized)
    .first();

  if (!team?.password_hash) {
    return c.json({ error: 'Invalid team name or password' }, 401);
  }

  const ok = await verifyPassword(String(password), team.password_hash);
  if (!ok) {
    return c.json({ error: 'Invalid team name or password' }, 401);
  }

  const token = await createTeamToken(secret, team.id);
  return c.json({
    ok: true,
    token,
    team: { id: team.id, team_name: team.team_name, username: team.username || normalized },
  });
});

app.get('/team/me', async (c) => {
  const auth = await requireTeam(c);
  if (auth.errorResponse) return auth.errorResponse;

  const registration = await c.env.DB.prepare(
    `SELECT id, team_name, manager_name, contact_number, email, captain_name, captain_mobile,
            captain_email, team_logo, username, payment_receipt, created_at
     FROM team_registrations WHERE id = ?`
  )
    .bind(auth.teamId)
    .first();

  if (!registration) {
    return c.json({ error: 'Team not found' }, 404);
  }

  const { results: players } = await c.env.DB.prepare(
    `SELECT id, player_name, qid_number, dob, photo, position, sort_order
     FROM registration_players
     WHERE registration_id = ?
     ORDER BY sort_order ASC, id ASC`
  )
    .bind(auth.teamId)
    .all();

  return c.json({ ...registration, players });
});

app.post('/team/me/players', async (c) => {
  const auth = await requireTeam(c);
  if (auth.errorResponse) return auth.errorResponse;
  const body = await c.req.json();
  const { player_name, photo = null, position = null } = body;
  const qid_number = digitsOnly(body.qid_number);
  const dob = body.dob;

  const fieldError = validatePlayerFields({ player_name, qid_number, dob });
  if (fieldError) {
    return c.json({ error: fieldError }, 400);
  }

  const countRow = await c.env.DB.prepare(
    'SELECT COUNT(*) AS total FROM registration_players WHERE registration_id = ?'
  )
    .bind(auth.teamId)
    .first();
  const total = Number(countRow?.total || 0);
  if (total >= MAX_PLAYERS) {
    return c.json({ error: `A team can have a maximum of ${MAX_PLAYERS} players` }, 400);
  }

  const result = await c.env.DB.prepare(
    `INSERT INTO registration_players
      (registration_id, player_name, qid_number, dob, photo, position, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(auth.teamId, String(player_name).trim(), qid_number, dob, photo, position, total)
    .run();

  return c.json({ id: result.meta.last_row_id, ok: true }, 201);
});

app.patch('/team/me/players/:id', async (c) => {
  const auth = await requireTeam(c);
  if (auth.errorResponse) return auth.errorResponse;
  const id = c.req.param('id');
  const body = await c.req.json();

  const current = await c.env.DB.prepare(
    'SELECT * FROM registration_players WHERE id = ? AND registration_id = ?'
  )
    .bind(id, auth.teamId)
    .first();
  if (!current) {
    return c.json({ error: 'Player not found' }, 404);
  }

  const next = {
    player_name: body.player_name ?? current.player_name,
    qid_number:
      body.qid_number !== undefined ? digitsOnly(body.qid_number) : current.qid_number,
    dob: body.dob ?? current.dob,
  };
  const fieldError = validatePlayerFields(next);
  if (fieldError) {
    return c.json({ error: fieldError }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE registration_players
     SET player_name = ?,
         qid_number = ?,
         dob = ?,
         photo = ?,
         position = ?
     WHERE id = ? AND registration_id = ?`
  )
    .bind(
      String(next.player_name).trim(),
      next.qid_number,
      next.dob,
      body.photo === undefined ? current.photo : body.photo,
      body.position === undefined ? current.position : body.position,
      id,
      auth.teamId
    )
    .run();

  return c.json({ ok: true });
});

app.delete('/team/me/players/:id', async (c) => {
  const auth = await requireTeam(c);
  if (auth.errorResponse) return auth.errorResponse;
  const id = c.req.param('id');
  const result = await c.env.DB.prepare(
    'DELETE FROM registration_players WHERE id = ? AND registration_id = ?'
  )
    .bind(id, auth.teamId)
    .run();
  if (!result.meta.changes) {
    return c.json({ error: 'Player not found' }, 404);
  }
  return c.json({ ok: true });
});

app.post('/admin/login', async (c) => {
  const secret = c.env.ADMIN_PASSWORD;
  if (!secret) {
    return c.json({ error: 'Admin is not configured' }, 503);
  }
  const { password } = await c.req.json();
  if (!password || password !== secret) {
    return c.json({ error: 'Invalid password' }, 401);
  }
  const token = await createAdminToken(secret);
  return c.json({ ok: true, token });
});

app.patch('/admin/settings', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const body = await c.req.json();
  if (typeof body.registration_open !== 'boolean') {
    return c.json({ error: 'registration_open (boolean) is required' }, 400);
  }
  if (body.registration_open) {
    const teams_registered = await countTeamRegistrations(c.env.DB);
    if (teams_registered >= MAX_TEAMS) {
      return c.json(
        {
          error: `Cannot open registration — maximum of ${MAX_TEAMS} teams already registered`,
          teams_registered,
          max_teams: MAX_TEAMS,
        },
        400
      );
    }
  }
  await setSetting(c.env.DB, 'registration_open', body.registration_open ? '1' : '0');
  return c.json({ ok: true, ...(await getRegistrationStatus(c.env.DB)) });
});

app.get('/admin/registrations/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const registration = await c.env.DB.prepare(
    `SELECT id, team_name, manager_name, contact_number, email, captain_name, captain_mobile,
            captain_email, team_logo, username, payment_receipt, created_at
     FROM team_registrations WHERE id = ?`
  )
    .bind(id)
    .first();
  if (!registration) {
    return c.json({ error: 'Team not found' }, 404);
  }

  const { results: players } = await c.env.DB.prepare(
    `SELECT id, player_name, qid_number, dob, photo, position, sort_order
     FROM registration_players
     WHERE registration_id = ?
     ORDER BY sort_order ASC, id ASC`
  )
    .bind(id)
    .all();

  return c.json({ ...registration, players });
});

app.patch('/admin/registrations/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const body = await c.req.json();
  const current = await c.env.DB.prepare('SELECT * FROM team_registrations WHERE id = ?')
    .bind(id)
    .first();
  if (!current) {
    return c.json({ error: 'Team not found' }, 404);
  }

  const team_name = body.team_name ?? current.team_name;

  let password_hash = current.password_hash;
  if (body.password !== undefined && body.password !== null && body.password !== '') {
    if (String(body.password).length < 6) {
      return c.json({ error: 'Password must be at least 6 characters' }, 400);
    }
    password_hash = await hashPassword(String(body.password));
  }

  let team_logo = current.team_logo;
  if (Object.prototype.hasOwnProperty.call(body, 'team_logo')) {
    if (body.team_logo && typeof body.team_logo === 'string' && body.team_logo.length > 500_000) {
      return c.json({ error: 'Team logo is too large' }, 400);
    }
    team_logo = body.team_logo || null;
  }

  // Keep team login username in sync with team name (seamless rename).
  let username = current.username;
  if (body.username !== undefined && body.username !== null && String(body.username).trim() !== '') {
    username = normalizeUsername(body.username);
  } else if (body.team_name !== undefined && body.team_name !== null) {
    username = normalizeUsername(team_name);
  }
  if (!username) {
    return c.json({ error: 'Team name is required for username' }, 400);
  }

  const conflict = await c.env.DB.prepare(
    `SELECT id FROM team_registrations
     WHERE id != ?
       AND (username = ? OR lower(trim(team_name)) = ?)
     LIMIT 1`
  )
    .bind(id, username, username)
    .first();
  if (conflict) {
    return c.json({ error: 'A team with this name is already registered' }, 409);
  }

  await c.env.DB.prepare(
    `UPDATE team_registrations
     SET team_name = ?,
         manager_name = ?,
         contact_number = ?,
         email = ?,
         captain_name = ?,
         captain_mobile = ?,
         captain_email = ?,
         username = ?,
         password_hash = ?,
         team_logo = ?
     WHERE id = ?`
  )
    .bind(
      team_name,
      body.manager_name ?? current.manager_name,
      body.contact_number ?? current.contact_number,
      body.email ?? current.email,
      body.captain_name ?? current.captain_name,
      body.captain_mobile ?? current.captain_mobile,
      body.captain_email ?? current.captain_email,
      username,
      password_hash,
      team_logo,
      id
    )
    .run();

  return c.json({ ok: true, username });
});

app.delete('/admin/registrations/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM registration_players WHERE registration_id = ?').bind(id).run();
  const result = await c.env.DB.prepare('DELETE FROM team_registrations WHERE id = ?').bind(id).run();
  if (!result.meta.changes) {
    return c.json({ error: 'Team not found' }, 404);
  }
  return c.json({ ok: true });
});

app.patch('/admin/players/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const body = await c.req.json();
  const current = await c.env.DB.prepare('SELECT * FROM registration_players WHERE id = ?')
    .bind(id)
    .first();
  if (!current) {
    return c.json({ error: 'Player not found' }, 404);
  }

  await c.env.DB.prepare(
    `UPDATE registration_players
     SET player_name = ?,
         qid_number = ?,
         dob = ?,
         position = ?
     WHERE id = ?`
  )
    .bind(
      body.player_name ?? current.player_name,
      body.qid_number ?? current.qid_number,
      body.dob ?? current.dob,
      body.position ?? current.position,
      id
    )
    .run();

  return c.json({ ok: true });
});

app.delete('/admin/players/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const result = await c.env.DB.prepare('DELETE FROM registration_players WHERE id = ?').bind(id).run();
  if (!result.meta.changes) {
    return c.json({ error: 'Player not found' }, 404);
  }
  return c.json({ ok: true });
});

app.post('/admin/matches', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const body = await c.req.json();
  const kickoff_at = normalizeKickoff(body.kickoff_at);
  const venue = String(body.venue || '').trim();
  const matchday = Number(body.matchday || 1);

  if (!kickoff_at) {
    return c.json({ error: 'kickoff date and time are required' }, 400);
  }
  if (!venue) {
    return c.json({ error: 'venue is required' }, 400);
  }
  if (!Number.isInteger(matchday) || matchday < 1) {
    return c.json({ error: 'matchday must be a positive number' }, 400);
  }

  let home_team_id;
  let away_team_id;
  try {
    home_team_id = await resolveClubTeamId(c.env.DB, {
      team_id: body.home_team_id,
      registration_id: body.home_registration_id,
    });
    away_team_id = await resolveClubTeamId(c.env.DB, {
      team_id: body.away_team_id,
      registration_id: body.away_registration_id,
    });
  } catch (err) {
    return c.json({ error: err.message }, err.status || 400);
  }

  if (home_team_id === away_team_id) {
    return c.json({ error: 'Home and away teams must be different' }, 400);
  }

  const status = MATCH_STATUSES.includes(body.status) ? body.status : 'scheduled';
  const tournament_id = await getTournamentId(c.env.DB);
  const result = await c.env.DB
    .prepare(
      `INSERT INTO matches
        (tournament_id, home_team_id, away_team_id, matchday, kickoff_at, venue, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(tournament_id, home_team_id, away_team_id, matchday, kickoff_at, venue, status)
    .run();

  return c.json({ ok: true, id: result.meta.last_row_id }, 201);
});

app.patch('/admin/matches/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const current = await c.env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(id).first();
  if (!current) {
    return c.json({ error: 'Match not found' }, 404);
  }

  const body = await c.req.json();
  let home_team_id = current.home_team_id;
  let away_team_id = current.away_team_id;

  if (body.home_team_id || body.home_registration_id) {
    try {
      home_team_id = await resolveClubTeamId(c.env.DB, {
        team_id: body.home_team_id,
        registration_id: body.home_registration_id,
      });
    } catch (err) {
      return c.json({ error: err.message }, err.status || 400);
    }
  }
  if (body.away_team_id || body.away_registration_id) {
    try {
      away_team_id = await resolveClubTeamId(c.env.DB, {
        team_id: body.away_team_id,
        registration_id: body.away_registration_id,
      });
    } catch (err) {
      return c.json({ error: err.message }, err.status || 400);
    }
  }

  if (home_team_id === away_team_id) {
    return c.json({ error: 'Home and away teams must be different' }, 400);
  }

  const kickoff_at = body.kickoff_at ? normalizeKickoff(body.kickoff_at) : current.kickoff_at;
  if (!kickoff_at) {
    return c.json({ error: 'kickoff date and time are invalid' }, 400);
  }

  const venue = body.venue != null ? String(body.venue).trim() : current.venue;
  if (!venue) {
    return c.json({ error: 'venue is required' }, 400);
  }

  const matchday =
    body.matchday != null ? Number(body.matchday) : current.matchday;
  if (!Number.isInteger(matchday) || matchday < 1) {
    return c.json({ error: 'matchday must be a positive number' }, 400);
  }

  const status = MATCH_STATUSES.includes(body.status) ? body.status : current.status;
  const home_score =
    body.home_score !== undefined ? optionalScore(body.home_score) : current.home_score;
  const away_score =
    body.away_score !== undefined ? optionalScore(body.away_score) : current.away_score;

  await c.env.DB
    .prepare(
      `UPDATE matches
       SET home_team_id = ?,
           away_team_id = ?,
           matchday = ?,
           kickoff_at = ?,
           venue = ?,
           status = ?,
           home_score = ?,
           away_score = ?
       WHERE id = ?`
    )
    .bind(
      home_team_id,
      away_team_id,
      matchday,
      kickoff_at,
      venue,
      status,
      home_score,
      away_score,
      id
    )
    .run();

  return c.json({ ok: true });
});

app.delete('/admin/matches/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM goals WHERE match_id = ?').bind(id).run();
  const result = await c.env.DB.prepare('DELETE FROM matches WHERE id = ?').bind(id).run();
  if (!result.meta.changes) {
    return c.json({ error: 'Match not found' }, 404);
  }
  return c.json({ ok: true });
});

/* ── Knockout bracket fixtures ─────────────────────────────────────────── */

/** Match day 00:00 Asia/Qatar — tighten HTTP cache once scores go live. */
const MATCH_DAY_START_MS = Date.parse('2026-12-11T00:00:00+03:00');

function bracketCacheControl() {
  if (Date.now() >= MATCH_DAY_START_MS) {
    // Live scores: allow brief shared cache, always revalidate in browser.
    return 'public, max-age=0, s-maxage=5, stale-while-revalidate=30';
  }
  // Pre-match: fixtures rarely change — short browser / medium edge cache + SWR.
  return 'public, max-age=120, s-maxage=300, stale-while-revalidate=86400';
}

function bracketEtagFromMatches(matches) {
  const token = (matches || [])
    .map(
      (m) =>
        `${m.id}:${m.team_a_id ?? ''}:${m.team_b_id ?? ''}:${m.score_a ?? ''}:${m.score_b ?? ''}:${m.pen_a ?? ''}:${m.pen_b ?? ''}:${m.winner_id ?? ''}:${m.kickoff_at ?? ''}`
    )
    .join('|');
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `"b${(hash >>> 0).toString(16)}"`;
}

/** In-memory last-good bracket for this isolate when D1 briefly errors. */
let lastGoodBracket = null;

app.get('/bracket', async (c) => {
  c.header('Cache-Control', bracketCacheControl());
  c.header('Vary', 'Accept-Encoding');
  try {
    // ensure:false — public GETs must not INSERT/UPDATE/CREATE (D1 free write quota).
    const data = await listBracket(c.env.DB, { ensure: false });
    lastGoodBracket = data;
    const etag = bracketEtagFromMatches(data.matches);
    c.header('ETag', etag);
    const inm = c.req.header('If-None-Match');
    if (inm && inm === etag) {
      return c.body(null, 304);
    }
    return c.json(data);
  } catch (err) {
    console.error('bracket read failed', err);
    if (lastGoodBracket?.matches?.length) {
      const etag = bracketEtagFromMatches(lastGoodBracket.matches);
      c.header('ETag', etag);
      c.header('X-Bracket-Fallback', 'memory');
      return c.json(lastGoodBracket);
    }
    return c.json(
      {
        error: 'Fixtures temporarily unavailable',
        rounds: ['R16', 'QF', 'SF', 'F'],
        schedule_note: '5 minutes gap between all matches',
        matches: [],
      },
      503
    );
  }
});

/** Cheap change token for live clients — full /bracket only when this differs. */
app.get('/bracket/version', async (c) => {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
  c.header('Pragma', 'no-cache');
  try {
    // Read-only version probe — never ensure/seed on this hot path.
    const { results } = await c.env.DB.prepare(
      `SELECT id, team_a_id, team_b_id, score_a, score_b, winner_id, updated_at
       FROM bracket_matches
       ORDER BY id ASC`
    ).all();
    const version = (results || [])
      .map(
        (m) =>
          `${m.id}:${m.team_a_id ?? ''}:${m.team_b_id ?? ''}:${m.score_a ?? ''}:${m.score_b ?? ''}:${m.winner_id ?? ''}:${m.updated_at ?? ''}`
      )
      .join('|');
    return c.json({ version });
  } catch (err) {
    console.error('bracket version failed', err);
    return c.json({ version: '', unavailable: true }, 503);
  }
});

app.post('/admin/bracket/draw', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const body = await c.req.json().catch(() => ({}));
  try {
    return c.json(await randomDraw(c.env.DB, body.team_ids));
  } catch (err) {
    return c.json({ error: err.message }, err.status || 400);
  }
});

app.put('/admin/bracket/assign', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const body = await c.req.json().catch(() => ({}));
  try {
    return c.json(await assignRoundOf16(c.env.DB, body.slots));
  } catch (err) {
    return c.json({ error: err.message }, err.status || 400);
  }
});

app.patch('/admin/bracket/matches/:id', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const body = await c.req.json().catch(() => ({}));
  try {
    return c.json(await updateBracketMatch(c.env.DB, Number(c.req.param('id')), body));
  } catch (err) {
    return c.json({ error: err.message }, err.status || 400);
  }
});

const SCORERS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS bracket_scorers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL,
  team_id INTEGER NOT NULL,
  player_id INTEGER,
  player_name TEXT NOT NULL,
  goals INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`;

function isMissingTable(err) {
  return /no such table/i.test(String(err?.message || err));
}

async function readScorerRows(db, matchId) {
  try {
    const stmt = matchId
      ? db.prepare(
          `SELECT s.id, s.match_id, s.team_id, s.player_id, s.player_name, s.goals, r.team_name
           FROM bracket_scorers s LEFT JOIN team_registrations r ON r.id = s.team_id
           WHERE s.match_id = ? ORDER BY s.id ASC`
        ).bind(matchId)
      : db.prepare(
          `SELECT s.id, s.match_id, s.team_id, s.player_id, s.player_name, s.goals, r.team_name
           FROM bracket_scorers s LEFT JOIN team_registrations r ON r.id = s.team_id
           ORDER BY s.id ASC`
        );
    const { results } = await stmt.all();
    return results || [];
  } catch (err) {
    if (isMissingTable(err)) return [];
    throw err;
  }
}

function rankScorers(rows) {
  const byKey = new Map();
  for (const row of rows) {
    const key = `${row.team_id}:${row.player_id || String(row.player_name).trim().toLowerCase()}`;
    const entry = byKey.get(key) || {
      player_id: row.player_id,
      player_name: row.player_name,
      team_id: row.team_id,
      team_name: row.team_name,
      goals: 0,
    };
    entry.goals += Number(row.goals) || 0;
    byKey.set(key, entry);
  }
  return [...byKey.values()]
    .filter((s) => s.goals > 0)
    .sort((a, b) => b.goals - a.goals || a.player_name.localeCompare(b.player_name));
}

app.get('/bracket/scorers', async (c) => {
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const rows = await readScorerRows(c.env.DB);
    return c.json({ scorers: rankScorers(rows), entries: rows });
  } catch (err) {
    console.error('scorers read failed', err);
    return c.json({ scorers: [], entries: [], unavailable: true });
  }
});

app.put('/admin/bracket/matches/:id/scorers', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  const db = c.env.DB;
  const matchId = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({}));
  const match = await db
    .prepare('SELECT id, team_a_id, team_b_id FROM bracket_matches WHERE id = ?')
    .bind(matchId)
    .first();
  if (!match) return c.json({ error: 'Match not found' }, 404);
  const teams = new Set([match.team_a_id, match.team_b_id].filter(Boolean));
  const list = Array.isArray(body.scorers) ? body.scorers : [];
  const clean = [];
  for (const item of list) {
    const name = String(item?.player_name || '').trim().slice(0, 80);
    const goals = Math.floor(Number(item?.goals));
    const teamId = Number(item?.team_id);
    if (!name || !Number.isFinite(goals) || goals <= 0) continue;
    if (!teams.has(teamId)) return c.json({ error: `Team for ${name} is not in this match` }, 400);
    let playerId = Number(item?.player_id) || null;
    let playerName = name;
    const player = playerId
      ? await db
          .prepare('SELECT id, player_name FROM registration_players WHERE id = ? AND registration_id = ?')
          .bind(playerId, teamId)
          .first()
      : await db
          .prepare(
            'SELECT id, player_name FROM registration_players WHERE registration_id = ? AND LOWER(TRIM(player_name)) = LOWER(?)'
          )
          .bind(teamId, name)
          .first();
    if (player) {
      playerId = player.id;
      playerName = player.player_name;
    } else {
      playerId = null;
    }
    clean.push({ teamId, playerId, playerName, goals });
  }
  await db.prepare(SCORERS_TABLE_SQL).run();
  const stmts = [db.prepare('DELETE FROM bracket_scorers WHERE match_id = ?').bind(matchId)];
  for (const s of clean) {
    stmts.push(
      db
        .prepare(
          'INSERT INTO bracket_scorers (match_id, team_id, player_id, player_name, goals) VALUES (?, ?, ?, ?, ?)'
        )
        .bind(matchId, s.teamId, s.playerId, s.playerName, s.goals)
    );
  }
  await db.batch(stmts);
  return c.json({ entries: await readScorerRows(db, matchId) });
});

app.post('/admin/bracket/reset', async (c) => {
  const denied = await requireAdmin(c);
  if (denied) return denied;
  try {
    return c.json(await resetBracket(c.env.DB));
  } catch (err) {
    return c.json({ error: err.message }, err.status || 400);
  }
});

export const onRequest = handle(app);
