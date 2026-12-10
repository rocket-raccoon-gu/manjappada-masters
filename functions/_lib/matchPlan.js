/**
 * Official Masters Cup match plan (11 Dec 2026, Asia/Qatar).
 * Final stays M16; M15 is the Losers Final (3rd Place) between SF losers.
 * Day kickoff 02:30 PM — schedule shifted −30 min from prior 03:00 PM plan.
 * Note: 5 minutes gap between all matches.
 */
export const TOURNAMENT_DATE = '2026-12-11';
export const VENUE_NAME = 'Mesaimeer Sports Club';
export const VENUE_CITY = 'Doha, Qatar';
export const VENUE_DISPLAY = `${VENUE_NAME}, ${VENUE_CITY}`;
export const SCHEDULE_NOTE = '5 minutes gap between all matches';

/** @type {Array<{ match_no: string, round: string, position: number, round_label: string, subtitle?: string|null, kickoff_at: string, slot_min: number, feeder_a: string|null, feeder_b: string|null, feeder_kind?: 'winner'|'loser' }>} */
export const MATCH_PLAN = [
  { match_no: 'M1', round: 'R16', position: 0, round_label: 'Round of 16', kickoff_at: '2026-12-11 14:30:00', slot_min: 20, feeder_a: null, feeder_b: null },
  { match_no: 'M2', round: 'R16', position: 1, round_label: 'Round of 16', kickoff_at: '2026-12-11 14:55:00', slot_min: 20, feeder_a: null, feeder_b: null },
  { match_no: 'M3', round: 'R16', position: 2, round_label: 'Round of 16', kickoff_at: '2026-12-11 15:20:00', slot_min: 20, feeder_a: null, feeder_b: null },
  { match_no: 'M4', round: 'R16', position: 3, round_label: 'Round of 16', kickoff_at: '2026-12-11 15:45:00', slot_min: 20, feeder_a: null, feeder_b: null },
  { match_no: 'M5', round: 'R16', position: 4, round_label: 'Round of 16', kickoff_at: '2026-12-11 16:10:00', slot_min: 20, feeder_a: null, feeder_b: null },
  { match_no: 'M6', round: 'R16', position: 5, round_label: 'Round of 16', kickoff_at: '2026-12-11 16:35:00', slot_min: 20, feeder_a: null, feeder_b: null },
  { match_no: 'M7', round: 'R16', position: 6, round_label: 'Round of 16', kickoff_at: '2026-12-11 17:00:00', slot_min: 20, feeder_a: null, feeder_b: null },
  { match_no: 'M8', round: 'R16', position: 7, round_label: 'Round of 16', kickoff_at: '2026-12-11 17:25:00', slot_min: 20, feeder_a: null, feeder_b: null },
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

export function matchNoForSlot(round, position) {
  return planForSlot(round, position)?.match_no || null;
}
