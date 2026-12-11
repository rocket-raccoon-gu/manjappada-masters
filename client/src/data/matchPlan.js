/**
 * Official Masters Cup match plan (11 Dec 2026, Asia/Qatar).
 * Final stays M16; M15 is Losers Final (3rd Place) between SF losers.
 * Day kickoff 02:30 PM — schedule shifted −30 min from prior 03:00 PM plan.
 */
export const TOURNAMENT_DATE = '2026-12-11';
/** M1 kickoff — always parse with explicit Qatar offset so countdown is correct worldwide. */
export const KICKOFF_ISO = '2026-12-11T14:30:00+03:00';
export const KICKOFF_MS = Date.parse(KICKOFF_ISO);
export const VENUE_NAME = 'Mesaimeer Sports Club';
export const VENUE_CITY = 'Doha, Qatar';
/** Public display string used on rules, schedule headers, meta, and admin defaults. */
export const VENUE_DISPLAY = `${VENUE_NAME}, ${VENUE_CITY}`;
export const SCHEDULE_NOTE = '5 minutes gap between all matches';

export const MATCH_PLAN = [
  { match_no: 'M1', round: 'R16', position: 0, round_label: 'Round of 16', kickoff_at: '2026-12-11 14:30:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 1', team_b_label: 'Team 2' },
  { match_no: 'M2', round: 'R16', position: 1, round_label: 'Round of 16', kickoff_at: '2026-12-11 14:55:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 3', team_b_label: 'Team 4' },
  { match_no: 'M3', round: 'R16', position: 2, round_label: 'Round of 16', kickoff_at: '2026-12-11 15:20:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 5', team_b_label: 'Team 6' },
  { match_no: 'M4', round: 'R16', position: 3, round_label: 'Round of 16', kickoff_at: '2026-12-11 15:45:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 7', team_b_label: 'Team 8' },
  { match_no: 'M5', round: 'R16', position: 4, round_label: 'Round of 16', kickoff_at: '2026-12-11 16:10:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 9', team_b_label: 'Team 10' },
  { match_no: 'M6', round: 'R16', position: 5, round_label: 'Round of 16', kickoff_at: '2026-12-11 16:35:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 11', team_b_label: 'Team 12' },
  { match_no: 'M7', round: 'R16', position: 6, round_label: 'Round of 16', kickoff_at: '2026-12-11 17:00:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 13', team_b_label: 'Team 14' },
  { match_no: 'M8', round: 'R16', position: 7, round_label: 'Round of 16', kickoff_at: '2026-12-11 17:25:00', slot_min: 20, feeder_a: null, feeder_b: null, team_a_label: 'Team 15', team_b_label: 'Team 16' },
  { match_no: 'M9', round: 'QF', position: 0, round_label: 'Quarter-final', kickoff_at: '2026-12-11 17:50:00', slot_min: 25, feeder_a: 'M1', feeder_b: 'M2' },
  { match_no: 'M10', round: 'QF', position: 1, round_label: 'Quarter-final', kickoff_at: '2026-12-11 18:20:00', slot_min: 25, feeder_a: 'M3', feeder_b: 'M4' },
  { match_no: 'M11', round: 'QF', position: 2, round_label: 'Quarter-final', kickoff_at: '2026-12-11 18:50:00', slot_min: 25, feeder_a: 'M5', feeder_b: 'M6' },
  { match_no: 'M12', round: 'QF', position: 3, round_label: 'Quarter-final', kickoff_at: '2026-12-11 19:20:00', slot_min: 25, feeder_a: 'M7', feeder_b: 'M8' },
  { match_no: 'M13', round: 'SF', position: 0, round_label: 'Semi-final', kickoff_at: '2026-12-11 19:55:00', slot_min: 30, feeder_a: 'M9', feeder_b: 'M10' },
  { match_no: 'M14', round: 'SF', position: 1, round_label: 'Semi-final', kickoff_at: '2026-12-11 20:35:00', slot_min: 30, feeder_a: 'M11', feeder_b: 'M12' },
  {
    match_no: 'M15',
    round: 'F',
    position: 1,
    round_label: 'Losers Final',
    subtitle: '3rd Place',
    kickoff_at: '2026-12-11 21:10:00',
    slot_min: 10,
    feeder_a: 'M13',
    feeder_b: 'M14',
    feeder_kind: 'loser',
  },
  { match_no: 'M16', round: 'F', position: 0, round_label: 'Final', kickoff_at: '2026-12-11 21:25:00', slot_min: 30, feeder_a: 'M13', feeder_b: 'M14' },
];

export function planForSlot(round, position) {
  return MATCH_PLAN.find((row) => row.round === round && row.position === position) || null;
}

/** Unsaved scores render as 0 (display only — never written back to D1). */
export function displayScore(value) {
  return value == null || value === '' ? 0 : value;
}

export function penaltyNote(match) {
  if (match?.pen_a == null || match?.pen_b == null) return '';
  return `Pens ${match.pen_a}-${match.pen_b}`;
}

/** Format kickoff for display in Asia/Qatar (e.g. 2:30 PM). */
export function formatKickoffDisplay(value) {
  if (!value) return '—';
  const raw = String(value).replace('T', ' ').trim();
  const match = raw.match(/(\d{4})-(\d{2})-(\d{2})[ ](\d{2}):(\d{2})/);
  if (!match) return raw;
  let hour = Number(match[4]);
  const minute = match[5];
  const ampm = hour >= 12 ? 'PM' : 'AM';
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${ampm}`;
}

function feederLabel(plan, feeder) {
  if (!feeder) return 'TBD';
  const kind = plan?.feeder_kind === 'loser' ? 'Loser' : 'Winner';
  return `${kind} ${feeder}`;
}

export function fixtureLabel(match, plan) {
  const row = plan || planForSlot(match.round, match.position);
  const a = match.team_a?.name;
  const b = match.team_b?.name;
  if (a && b) return `${a} v ${b}`;
  if (match.round === 'R16') {
    const left = a || row?.team_a_label || 'TBD';
    const right = b || row?.team_b_label || 'TBD';
    return `${left} v ${right}`;
  }
  const left = a || feederLabel(row, row?.feeder_a);
  const right = b || feederLabel(row, row?.feeder_b);
  return `${left} v ${right}`;
}

export function enrichMatchesWithPlan(matches) {
  const byKey = new Map((matches || []).map((m) => [`${m.round}:${m.position}`, m]));
  return MATCH_PLAN.map((plan) => {
    const existing = byKey.get(`${plan.round}:${plan.position}`) || {};
    const merged = {
      ...existing,
      match_no: existing.match_no || plan.match_no,
      slot_min: existing.slot_min != null ? existing.slot_min : plan.slot_min,
      kickoff_at: existing.kickoff_at || plan.kickoff_at,
      round: plan.round,
      position: plan.position,
      round_label: plan.round_label,
      subtitle: plan.subtitle || existing.subtitle || null,
      feeder_a: plan.feeder_a,
      feeder_b: plan.feeder_b,
      feeder_kind: plan.feeder_kind || 'winner',
    };
    if (plan.round === 'R16') {
      if (!merged.team_a) {
        merged.team_a = { id: null, name: plan.team_a_label, logo: null, placeholder: true };
      }
      if (!merged.team_b) {
        merged.team_b = { id: null, name: plan.team_b_label, logo: null, placeholder: true };
      }
    } else {
      if (!merged.team_a) {
        merged.team_a = {
          id: null,
          name: feederLabel(plan, plan.feeder_a),
          logo: null,
          placeholder: true,
        };
      }
      if (!merged.team_b) {
        merged.team_b = {
          id: null,
          name: feederLabel(plan, plan.feeder_b),
          logo: null,
          placeholder: true,
        };
      }
    }
    merged.fixture_label = fixtureLabel(merged, plan);
    return merged;
  });
}
