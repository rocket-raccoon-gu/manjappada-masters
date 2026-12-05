import { Link } from 'react-router-dom';
import { titleSponsor, partners } from '../data/sponsors.js';

function Logo({ sponsor, eager, variant }) {
  const src =
    variant === 'light' && sponsor.imageOnLight ? sponsor.imageOnLight : sponsor.image;
  return (
    <span className={`sponsor-logo${sponsor.tone ? ` is-${sponsor.tone}` : ''}`}>
      <img
        src={src}
        alt={sponsor.alt}
        width={sponsor.width}
        height={sponsor.height}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
    </span>
  );
}

export default function Sponsors({ showAllLink = false }) {
  return (
    <section className="section sponsors-section" id="sponsors" aria-labelledby="sponsors-title">
      <div className="container">
        <div className="section-head reveal">
          <div>
            <h2 id="sponsors-title">Our valued partners</h2>
            <p>Thank you to the partners who believe in community sports and make Masters Cup 2026 possible.</p>
          </div>
          {showAllLink && (
            <Link to="/sponsors" className="muted">
              All partners →
            </Link>
          )}
        </div>

        <article className="sponsor-title reveal">
          <Logo sponsor={titleSponsor} eager />
          <div className="sponsor-title-copy">
            <span className="sponsor-badge">{titleSponsor.tier}</span>
            <h3>{titleSponsor.name}</h3>
            <p>
              Proud to welcome QD Industries as the Title Sponsor of Masters Cup 2026 — 7&apos;s Knockout
              Tournament presented by Manjappada Qatar Wing.
            </p>
          </div>
        </article>

        <ul className="sponsor-grid">
          {partners.map((sponsor, index) => (
            <li
              key={sponsor.id}
              className={`sponsor-card reveal${sponsor.tone ? ` is-${sponsor.tone}` : ''}`}
              style={{ '--reveal-delay': `${index * 60}ms` }}
            >
              <Logo sponsor={sponsor} />
              <div className="sponsor-meta">
                <strong>{sponsor.name}</strong>
                <span className="sponsor-role">{sponsor.tier}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
