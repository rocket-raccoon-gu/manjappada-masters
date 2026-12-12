import { useEffect, useState } from 'react';
import { KICKOFF_MS, enrichMatchesWithPlan } from '../data/matchPlan.js';
import useLiveBracket from '../hooks/useLiveBracket.js';

/** Kickoff: 11 December 2026, 14:30 Asia/Qatar (UTC+3) — M1 first whistle. */
export const EVENT_START_MS = KICKOFF_MS;

function splitRemaining(ms) {
  const total = Math.max(0, ms);
  const days = Math.floor(total / 86_400_000);
  const hours = Math.floor((total % 86_400_000) / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1_000);
  return { days, hours, minutes, seconds, done: total === 0 };
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function championName(matches) {
  const final = enrichMatchesWithPlan(matches || []).find((m) => m.match_no === 'M16');
  if (!final?.winner_id) return null;
  if (final.team_a_id === final.winner_id) return final.team_a?.name || 'OKAYOMA FC';
  if (final.team_b_id === final.winner_id) return final.team_b?.name || 'OKAYOMA FC';
  return final.winner?.name || 'OKAYOMA FC';
}

export default function HeroCountdown() {
  const { data } = useLiveBracket();
  const [parts, setParts] = useState(() => splitRemaining(EVENT_START_MS - Date.now()));

  useEffect(() => {
    const tick = () => setParts(splitRemaining(EVENT_START_MS - Date.now()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const units = [
    { label: 'Days', value: String(parts.days) },
    { label: 'Hours', value: pad(parts.hours) },
    { label: 'Mins', value: pad(parts.minutes) },
    { label: 'Secs', value: pad(parts.seconds) },
  ];

  const champion = championName(data?.matches);

  if (parts.done && champion) {
    return (
      <div className="hero-countdown hero-champions" aria-live="polite">
        <p className="hero-countdown-label">Champions</p>
        <p className="hero-countdown-live">{champion}</p>
      </div>
    );
  }

  if (parts.done) {
    return (
      <div className="hero-countdown" aria-live="polite">
        <p className="hero-countdown-live">Masters Cup</p>
      </div>
    );
  }

  return (
    <div className="hero-countdown" role="timer" aria-live="polite" aria-atomic="true">
      <p className="hero-countdown-label">Countdown to kickoff</p>
      <div className="hero-countdown-grid">
        {units.map((unit) => (
          <div key={unit.label} className="hero-countdown-unit">
            <strong>{unit.value}</strong>
            <span>{unit.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
