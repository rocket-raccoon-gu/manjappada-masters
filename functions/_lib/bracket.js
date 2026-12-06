export const BRACKET_ROUNDS = ['R16', 'QF', 'SF', 'F'];

export const ROUND_LABELS = {
  R16: 'Round of 16',
  QF: 'Quarterfinals',
  SF: 'Semi Finals',
  F: 'Final',
};

export const ROUND_SIZES = {
  R16: 8,
  QF: 4,
  SF: 2,
  // F position 0 = Final (M16); F position 1 = Losers Final / 3rd Place (M15)
  F: 2,
};

/** Map a finished match to the next-round slot that receives its winner. */
export function nextSlot(round, position) {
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

/** Semi-final losers feed the 3rd-place match (F position 1 / M15). */
export function loserSlot(round, position) {
  if (round === 'SF') {
    return { round: 'F', position: 1, side: position % 2 === 0 ? 'a' : 'b' };
  }
  return null;
}

export function optionalScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

export function optionalId(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizeKickoff(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim().replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return null;
}

export function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function emptyBracketSlots() {
  const slots = [];
  for (const round of BRACKET_ROUNDS) {
    for (let position = 0; position < ROUND_SIZES[round]; position += 1) {
      slots.push({ round, position });
    }
  }
  return slots;
}

/** Collect all downstream (round, position) pairs that depend on a match. */
export function downstreamSlots(round, position) {
  const out = [];
  let cur = nextSlot(round, position);
  while (cur) {
    out.push({ round: cur.round, position: cur.position });
    // Both sides of a next match may feed further rounds; walk from this slot as a whole.
    cur = nextSlot(cur.round, cur.position);
  }
  return out;
}
