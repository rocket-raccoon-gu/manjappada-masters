import TournamentBracket from '../components/TournamentBracket.jsx';
import useReveal from '../hooks/useReveal.js';

export default function Fixtures() {
  useReveal();

  return (
    <>
      <section className="section fixtures-intro">
        <div className="container">
          <div className="page-hero">
            <h1>Fixtures</h1>
            <p>Masters Cup knockout path — Round of 16 through to the Final.</p>
          </div>
        </div>
      </section>
      <TournamentBracket showHeading={false} />
    </>
  );
}
