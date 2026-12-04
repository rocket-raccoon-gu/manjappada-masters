import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Fixtures from './pages/Fixtures.jsx';
import Standings from './pages/Standings.jsx';
import Teams from './pages/Teams.jsx';
import TeamDetail from './pages/TeamDetail.jsx';
import Register from './pages/Register.jsx';
import RegistrationDetail from './pages/RegistrationDetail.jsx';
import TeamPortal from './pages/TeamPortal.jsx';
import Admin from './pages/Admin.jsx';
import Rules from './pages/Rules.jsx';
import SponsorsPage from './pages/SponsorsPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/fixtures" element={<Fixtures />} />
        <Route path="/standings" element={<Standings />} />
        <Route path="/teams" element={<Teams />} />
        <Route path="/teams/:id" element={<TeamDetail />} />
        <Route path="/registrations/:id" element={<RegistrationDetail />} />
        <Route path="/register" element={<Register />} />
        <Route path="/team" element={<TeamPortal />} />
        <Route path="/rules" element={<Rules />} />
        <Route path="/sponsors" element={<SponsorsPage />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/panel" element={<Admin />} />
      </Route>
    </Routes>
  );
}
