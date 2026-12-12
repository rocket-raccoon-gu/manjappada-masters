import { api } from '../api';
import useApi from '../hooks/useApi';
import useReveal from '../hooks/useReveal.js';
import Sponsors from '../components/Sponsors.jsx';
import TournamentReel from '../components/TournamentReel.jsx';
import TournamentBracket from '../components/TournamentBracket.jsx';
import MatchSchedule from '../components/MatchSchedule.jsx';
import HeroCarousel from '../components/HeroCarousel.jsx';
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
      <HeroCarousel registrationOpen={registrationOpen} />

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
