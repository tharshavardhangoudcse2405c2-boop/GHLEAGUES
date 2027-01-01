import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RequireAdmin, RequireOrganizer, RequirePlayer } from './components/RouteGuards';
import { AuthProvider } from './context/AuthContext';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { ContactPage } from './pages/ContactPage';
import { HomePage } from './pages/HomePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { PlayerLoginPage } from './pages/PlayerLoginPage';
import { PlayerRegisterPage } from './pages/PlayerRegisterPage';
import { ResultsPage } from './pages/ResultsPage';
import { TeamsPage } from './pages/TeamsPage';
import { TournamentDetailPage } from './pages/TournamentDetailPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { WinnersPage } from './pages/WinnersPage';
import { AdminCommsAndSettingsPage } from './pages/admin/AdminCommsAndSettingsPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminLeaderboardPage } from './pages/admin/AdminLeaderboardPage';
import { AdminMatchesPage } from './pages/admin/AdminMatchesPage';
import { AdminOrganizersPage } from './pages/admin/AdminOrganizersPage';
import { AdminPaymentsAndPrizesPage } from './pages/admin/AdminPaymentsAndPrizesPage';
import { AdminQrPaymentsPage } from './pages/admin/AdminQrPaymentsPage';
import { AdminResultsPage } from './pages/admin/AdminResultsPage';
import { AdminTeamsAndPlayersPage } from './pages/admin/AdminTeamsAndPlayersPage';
import { AdminTournamentsPage } from './pages/admin/AdminTournamentsPage';
import { OrganizerCreateTournamentPage } from './pages/organizer/OrganizerCreateTournamentPage';
import { OrganizerDashboardPage } from './pages/organizer/OrganizerDashboardPage';
import { OrganizerManagePage } from './pages/organizer/OrganizerManagePage';
import { PlayerBecomeOrganizerPage } from './pages/player/PlayerBecomeOrganizerPage';
import { PlayerDashboardPage } from './pages/player/PlayerDashboardPage';
import { PlayerJoinTournamentPage } from './pages/player/PlayerJoinTournamentPage';
import { PlayerPaymentUploadPage } from './pages/player/PlayerPaymentUploadPage';
import { PlayerPaymentsAndNotificationsPage } from './pages/player/PlayerPaymentsAndNotificationsPage';
import { PlayerProfilePage } from './pages/player/PlayerProfilePage';
import { PlayerTeamPage } from './pages/player/PlayerTeamPage';
import { PlayerTournamentsAndMatchesPage } from './pages/player/PlayerTournamentsAndMatchesPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Website */}
            <Route path="/" element={<HomePage />} />
            <Route path="/tournaments" element={<TournamentsPage />} />
            <Route path="/tournaments/:tournamentId" element={<TournamentDetailPage />} />
            <Route path="/leaderboard" element={<LeaderboardPage />} />
            <Route path="/results" element={<ResultsPage />} />
            <Route path="/teams" element={<TeamsPage />} />
            <Route path="/winners" element={<WinnersPage />} />
            <Route path="/contact" element={<ContactPage />} />

            {/* Separate Auth Entry Points */}
            <Route path="/login" element={<PlayerLoginPage />} />
            <Route path="/register" element={<PlayerRegisterPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />

            {/* Separate Admin Portal */}
            <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="/admin/dashboard" element={<RequireAdmin><AdminDashboardPage /></RequireAdmin>} />
            <Route path="/admin/tournaments" element={<RequireAdmin><AdminTournamentsPage /></RequireAdmin>} />
            <Route path="/admin/tournaments/new" element={<RequireAdmin><AdminTournamentsPage startCreating /></RequireAdmin>} />
            <Route path="/admin/teams" element={<RequireAdmin><AdminTeamsAndPlayersPage tab="teams" /></RequireAdmin>} />
            <Route path="/admin/players" element={<RequireAdmin><AdminTeamsAndPlayersPage tab="players" /></RequireAdmin>} />
            <Route path="/admin/organizers" element={<RequireAdmin><AdminOrganizersPage /></RequireAdmin>} />
            <Route path="/admin/registrations" element={<RequireAdmin><AdminTeamsAndPlayersPage tab="registrations" /></RequireAdmin>} />
            <Route path="/admin/matches" element={<RequireAdmin><AdminMatchesPage /></RequireAdmin>} />
            <Route path="/admin/results" element={<RequireAdmin><AdminResultsPage /></RequireAdmin>} />
            <Route path="/admin/leaderboard" element={<RequireAdmin><AdminLeaderboardPage /></RequireAdmin>} />
            <Route path="/admin/qr-payments" element={<RequireAdmin><AdminQrPaymentsPage /></RequireAdmin>} />
            <Route path="/admin/payments" element={<RequireAdmin><AdminPaymentsAndPrizesPage tab="payments" /></RequireAdmin>} />
            <Route path="/admin/prizes" element={<RequireAdmin><AdminPaymentsAndPrizesPage tab="prizes" /></RequireAdmin>} />
            <Route path="/admin/announcements" element={<RequireAdmin><AdminCommsAndSettingsPage section="announcements" /></RequireAdmin>} />
            <Route path="/admin/notifications" element={<RequireAdmin><AdminCommsAndSettingsPage section="notifications" /></RequireAdmin>} />
            <Route path="/admin/reports" element={<RequireAdmin><AdminCommsAndSettingsPage section="reports" /></RequireAdmin>} />
            <Route path="/admin/settings" element={<RequireAdmin><AdminCommsAndSettingsPage section="settings" /></RequireAdmin>} />
            <Route path="/admin/profile" element={<RequireAdmin><AdminCommsAndSettingsPage section="profile" /></RequireAdmin>} />

            {/* Separate Tournament Organizer Portal */}
            <Route path="/organizer" element={<Navigate to="/organizer/dashboard" replace />} />
            <Route path="/organizer/dashboard" element={<RequireOrganizer><OrganizerDashboardPage /></RequireOrganizer>} />
            <Route path="/organizer/create-tournament" element={<RequireOrganizer><OrganizerCreateTournamentPage /></RequireOrganizer>} />
            <Route path="/organizer/tournaments" element={<RequireOrganizer><OrganizerManagePage section="tournaments" /></RequireOrganizer>} />
            <Route path="/organizer/proposals" element={<RequireOrganizer><OrganizerManagePage section="proposals" /></RequireOrganizer>} />
            <Route path="/organizer/matches" element={<RequireOrganizer><OrganizerManagePage section="matches" /></RequireOrganizer>} />
            <Route path="/organizer/announcements" element={<RequireOrganizer><OrganizerManagePage section="announcements" /></RequireOrganizer>} />

            {/* Separate Player Portal */}
            <Route path="/player" element={<Navigate to="/player/dashboard" replace />} />
            <Route path="/player/dashboard" element={<RequirePlayer><PlayerDashboardPage /></RequirePlayer>} />
            <Route path="/player/profile" element={<RequirePlayer><PlayerProfilePage /></RequirePlayer>} />
            <Route path="/player/team" element={<RequirePlayer><PlayerTeamPage /></RequirePlayer>} />
            <Route path="/player/tournaments" element={<RequirePlayer><PlayerJoinTournamentPage /></RequirePlayer>} />
            <Route path="/player/become-organizer" element={<RequirePlayer><PlayerBecomeOrganizerPage /></RequirePlayer>} />
            <Route path="/player/create-tournament" element={<Navigate to="/organizer/create-tournament" replace />} />
            <Route path="/player/my-tournaments" element={<RequirePlayer><PlayerTournamentsAndMatchesPage section="my-tournaments" /></RequirePlayer>} />
            <Route path="/player/matches" element={<RequirePlayer><PlayerTournamentsAndMatchesPage section="matches" /></RequirePlayer>} />
            <Route path="/player/room-details" element={<RequirePlayer><PlayerTournamentsAndMatchesPage section="room-details" /></RequirePlayer>} />
            <Route path="/player/reminders" element={<RequirePlayer><PlayerTournamentsAndMatchesPage section="reminders" /></RequirePlayer>} />
            <Route path="/player/results" element={<RequirePlayer><PlayerTournamentsAndMatchesPage section="results" /></RequirePlayer>} />
            <Route path="/player/leaderboard" element={<RequirePlayer><PlayerTournamentsAndMatchesPage section="leaderboard" /></RequirePlayer>} />
            <Route path="/player/stats" element={<RequirePlayer><PlayerTournamentsAndMatchesPage section="stats" /></RequirePlayer>} />
            <Route path="/player/payment-upload" element={<RequirePlayer><PlayerPaymentUploadPage /></RequirePlayer>} />
            <Route path="/player/payments" element={<RequirePlayer><PlayerPaymentsAndNotificationsPage section="payments" /></RequirePlayer>} />
            <Route path="/player/notifications" element={<RequirePlayer><PlayerPaymentsAndNotificationsPage section="notifications" /></RequirePlayer>} />
            <Route path="/player/support" element={<RequirePlayer><PlayerPaymentsAndNotificationsPage section="support" /></RequirePlayer>} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
