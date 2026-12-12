function sideName(match, teamId) {
  if (!match || teamId == null) return null;
  if (match.team_a_id === teamId) return match.team_a?.name || null;
  if (match.team_b_id === teamId) return match.team_b?.name || null;
  return null;
}

function loserId(match) {
  if (!match?.winner_id || !match.team_a_id || !match.team_b_id) return null;
  if (match.winner_id === match.team_a_id) return match.team_b_id;
  if (match.winner_id === match.team_b_id) return match.team_a_id;
  return null;
}

/** Final places from M16 and the M15 losers final. Empty until both matches have a winner. */
export function finishingPlaces(matches) {
  const list = matches || [];
  const final = list.find((m) => m.match_no === 'M16' || (m.round === 'F' && m.position === 0));
  const losersFinal = list.find((m) => m.match_no === 'M15' || (m.round === 'F' && m.position === 1));
  const first = sideName(final, final?.winner_id);
  const secondId = loserId(final);
  const second = sideName(final, secondId);
  const third = sideName(losersFinal, losersFinal?.winner_id);
  const fourthId = loserId(losersFinal);
  const fourth = sideName(losersFinal, fourthId);
  if (!first || !second || !third || !fourth) return [];
  return [
    { place: '1st', label: 'Champions', name: first },
    { place: '2nd', label: 'Runners-up', name: second },
    { place: '3rd', label: 'Third place', name: third },
    { place: '4th', label: 'Fourth place', name: fourth },
  ];
}
