import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import HeroCountdown from './HeroCountdown.jsx';

const SLIDES = [
  {
    id: 'coming-soon',
    label: 'Coming soon tournaments',
  },
  {
    id: 'masters',
    label: 'Masters Cup 2026',
  },
];

const INTERVAL_MS = 6500;

export default function HeroCarousel({ registrationOpen }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const slide = SLIDES[active];
  const isPoster = slide.id === 'coming-soon';

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (paused || reduce) return undefined;
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % SLIDES.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [paused]);

  function go(delta) {
    setActive((prev) => (prev + delta + SLIDES.length) % SLIDES.length);
  }

  return (
    <section
      className="hero"
      aria-roledescription="carousel"
      aria-label="Tournament highlights"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <div className={`hero-stage hero-carousel${isPoster ? ' is-poster' : ''}`}>
        <div
          className={`hero-slide${isPoster ? ' is-active' : ''}`}
          aria-hidden={!isPoster}
        >
          <img
            className="hero-poster"
            src="/coming-soon-tournaments.jpg"
            alt="Coming soon: M5L Manjappada Super League, Junior Super Cup Season 2, and MVC Manjappada Veterans Cup 2027"
            width={1600}
            height={900}
            decoding="async"
          />
        </div>

        <div
          className={`hero-slide${isPoster ? '' : ' is-active'}`}
          aria-hidden={isPoster}
        >
          <img
            className="hero-bg"
            src="/mmfl-hero-bg-v2.jpg"
            alt=""
            width={2560}
            height={1280}
            decoding="async"
          />
          <div className="hero-overlay">
            <div className="hero-logos">
              <img
                className="hero-kbfc"
                src="/manjappada-kbfc-supporters-logo.png"
                alt="Manjappada KBFC Supporters Club"
                width={220}
                height={220}
              />
              <img
                className="hero-crest"
                src="/mmfl-logo-transparent.png"
                alt="MMC Manjappada Masters Cup 2026"
                width={554}
                height={640}
                decoding="async"
              />
              <img
                className="hero-qd"
                src="/sponsors/qd-industries-white.webp"
                alt="QD Industries — Title Sponsor"
                width={220}
                height={220}
              />
            </div>
            <div className="hero-headline">
              <p className="hero-line hero-presents">Manjappada presents</p>
              <p className="hero-line hero-title-sponsor">QD Industries</p>
              <h1 className="hero-line hero-masters">Masters Cup</h1>
              <p className="hero-line hero-tournament">7&apos;s Football Tournament 2026</p>
              <HeroCountdown />
            </div>
            <div className="hero-facts">
              <div className="hero-fact hero-age">
                <span>Masters teams</span>
                <strong>Age 35 &amp; above</strong>
              </div>
              <div className="hero-fact hero-date">
                <span>December</span>
                <strong>11</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="hero-carousel-controls">
          <button type="button" className="hero-carousel-arrow" onClick={() => go(-1)} aria-label="Previous slide">
            ‹
          </button>
          <div className="hero-carousel-dots" role="tablist" aria-label="Hero slides">
            {SLIDES.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={index === active}
                className={`hero-carousel-dot${index === active ? ' is-active' : ''}`}
                onClick={() => setActive(index)}
              >
                <span className="sr-only">{item.label}</span>
              </button>
            ))}
          </div>
          <button type="button" className="hero-carousel-arrow" onClick={() => go(1)} aria-label="Next slide">
            ›
          </button>
        </div>
      </div>

      <div className="hero-band">
        <div className="container hero-band-inner">
          <div className="hero-content">
            {isPoster ? (
              <p className="hero-copy">
                Manjappada Qatar Wing presents three tournaments. M5L Manjappada Super League, Junior
                Super Cup Season 2, and MVC Manjappada Veterans Cup 2027. Stay tuned for dates and
                registration.
              </p>
            ) : (
              <p className="hero-copy">
                Masters teams · Age 35 &amp; above · 11 December 2026 · Mesaimeer Sports Club, Doha ·
                Fixtures, champions, and every club that played.
              </p>
            )}
          </div>
          <div className="cta-row">
            {registrationOpen ? (
              <Link className="btn btn-primary" to="/register">
                Join Now
              </Link>
            ) : (
              <span className="reg-closed-badge">Registration closed</span>
            )}
            <Link className="btn btn-ghost" to="/fixtures">
              View fixtures
            </Link>
            <Link className="btn btn-ghost" to="/team">
              Team login
            </Link>
            <Link className="btn btn-ghost" to="/rules">
              Rules
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
