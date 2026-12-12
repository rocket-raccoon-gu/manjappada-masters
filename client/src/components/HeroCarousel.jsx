import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const SLIDES = [
  {
    id: 'coming-soon',
    label: 'Coming soon tournaments',
    src: '/coming-soon-tournaments.jpg',
    alt: 'Coming soon: M5L Manjappada Super League, Junior Super Cup Season 2, and MVC Manjappada Veterans Cup 2027',
    copy: 'Manjappada Qatar Wing presents three tournaments. M5L Manjappada Super League, Junior Super Cup Season 2, and MVC Manjappada Veterans Cup 2027. Stay tuned for dates and registration.',
  },
  {
    id: 'winner',
    label: 'Masters Cup 2026 winner',
    src: '/masters-cup-winner-landscape.jpg',
    alt: 'OKAYOMA FC, Masters Cup 2026 winner',
    copy: 'OKAYOMA FC are the Masters Cup 2026 champions. Mumbai United finished runners-up, Newton FC third, and Warriors FC fourth.',
  },
  {
    id: 'runners-up',
    label: 'Masters Cup 2026 runners-up',
    src: '/masters-cup-runners-up-landscape.jpg',
    alt: 'Mumbai United, Masters Cup 2026 runners-up',
    copy: 'Mumbai United are the Masters Cup 2026 runners-up.',
  },
];

const INTERVAL_MS = 6500;

export default function HeroCarousel({ registrationOpen }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const slide = SLIDES[active];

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
      <div className="hero-stage hero-carousel is-poster">
        {SLIDES.map((item, index) => (
          <div
            key={item.id}
            className={`hero-slide${index === active ? ' is-active' : ''}`}
            aria-hidden={index !== active}
          >
            <img
              className="hero-poster"
              src={item.src}
              alt={item.alt}
              width={1600}
              height={900}
              decoding="async"
            />
          </div>
        ))}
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

      <div className="hero-band">
        <div className="container hero-band-inner">
          <div className="hero-content">
            <p className="hero-copy">{slide.copy}</p>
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
