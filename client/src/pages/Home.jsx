import { Link } from 'react-router-dom';
import { api } from '../api';
import useApi from '../hooks/useApi';
import useReveal from '../hooks/useReveal.js';
import Sponsors from '../components/Sponsors.jsx';
import TournamentReel from '../components/TournamentReel.jsx';
import TournamentBracket from '../components/TournamentBracket.jsx';
import MatchSchedule from '../components/MatchSchedule.jsx';
import HeroCountdown from '../components/HeroCountdown.jsx';
import FeaturedFirstMatch from '../components/FeaturedFirstMatch.jsx';
import FinishingPlaces from '../components/FinishingPlaces.jsx';
import TopScorers from '../components/TopScorers.jsx';
import { isRegistrationAccepting } from '../utils/registration.js';

export default function Home() {
  useReveal();
  const settings = useApi(() => api.settings(), []);
  const registrationOpen = isRegistrationAccepting(settings.data);

  return (
    <>
      <section className="hero" aria-label="Masters Cup 2026">
        <div className="hero-stage">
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
        <div className="hero-band">
          <div className="container hero-band-inner">
            <div className="hero-content">
              <p className="hero-copy">
                Masters teams · Age 35 &amp; above · 11 December 2026 · Mesaimeer Sports Club, Doha · Fixtures, champions, and every club that played.
              </p>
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

      <FeaturedFirstMatch />

      <FinishingPlaces />

      <TopScorers limit={5} fullListLink />

      <TournamentReel />

      <TournamentBracket />

      <MatchSchedule compact />

      <Sponsors showAllLink />
    </>
  );
}
