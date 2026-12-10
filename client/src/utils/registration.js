export const MAX_TEAMS = 17;

/** True when new team registrations are accepted (flag open and under capacity). */
export function isRegistrationAccepting(settings) {
  // Default closed until settings load — avoids flashing Join Now after a manual close.
  if (!settings) return false;
  if (typeof settings.accepting_registrations === 'boolean') {
    return settings.accepting_registrations;
  }
  const max = Number(settings.max_teams) || MAX_TEAMS;
  const count = Number(settings.teams_registered);
  if (Number.isFinite(count) && count >= max) return false;
  return settings.registration_open === true;
}
