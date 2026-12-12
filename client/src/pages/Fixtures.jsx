import TournamentBracket from '../components/TournamentBracket.jsx';
import MatchSchedule from '../components/MatchSchedule.jsx';
import FinishingPlaces from '../components/FinishingPlaces.jsx';
import TopScorers from '../components/TopScorers.jsx';
import useReveal from '../hooks/useReveal.js';

export default function Fixtures() {
  useReveal();

  return (
    <>
      <section className="section fixtures-intro">
        <div className="container">
          <div className="page-hero">
            <h1>Fixtures</h1>
            <p>Masters Cup knockout path — Round of 16 through to the Final · 11 December 2026 · Mesaimeer Sports Club, Doha, Qatar.</p>
          </div>
        </div>
      </section>
      <FinishingPlaces />
      <TopScorers />
      <TournamentBracket showHeading={false} />
      <MatchSchedule />
    </>
  );
}
