import useLiveBracket from '../hooks/useLiveBracket.js';
import { enrichMatchesWithPlan } from '../data/matchPlan.js';
import { finishingPlaces } from '../data/finishingPlaces.js';

export default function FinishingPlaces() {
  const { data } = useLiveBracket();
  const places = finishingPlaces(enrichMatchesWithPlan(data?.matches || []));
  if (!places.length) return null;

  return (
    <section className="finishing-places-section reveal" aria-labelledby="finishing-places-heading">
      <div className="container">
        <div className="finishing-places">
          <p className="finishing-places-kicker" id="finishing-places-heading">
            Final places
          </p>
          <ol className="finishing-places-list">
            {places.map((row) => (
              <li key={row.place} className={`finishing-place is-${row.place}`}>
                <span className="finishing-place-rank">{row.place}</span>
                <span className="finishing-place-name">{row.name}</span>
                <span className="finishing-place-label">{row.label}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
