import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Alert } from '../components/Alert.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { AuthPage } from '../pages/AuthPage.jsx';
import { DashboardPage } from '../pages/DashboardPage.jsx';
import { PlaceholderPage } from '../pages/PlaceholderPage.jsx';
import { CreateTicketPage } from '../pages/CreateTicketPage.jsx';
import { TicketListPage } from '../pages/TicketListPage.jsx';
import { TicketDetailPage } from '../pages/TicketDetailPage.jsx';
import { SlaPolicyPage } from '../pages/SlaPolicyPage.jsx';
import { KnowledgePage } from '../pages/KnowledgePage.jsx';
import { KnowledgeArticlePage } from '../pages/KnowledgeArticlePage.jsx';

const ROLE_HOME = { EMPLOYEE: '/dashboard', AGENT: '/dashboard', ADMIN: '/dashboard' };

function SessionGate() {
  const { isLoading, sessionError, refreshUser } = useAuth();
  if (isLoading) return <main className="grid min-h-screen place-items-center bg-slate-50"><LoadingSpinner label="Restoring your FlowDesk session…" /></main>;
  if (sessionError) return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5">
      <Alert variant="error" title="FlowDesk could not verify your session">{sessionError.message || 'The service is unavailable. Please try again.'}</Alert>
      <button type="button" onClick={() => refreshUser()} className="mt-4 self-start rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800">Try again</button>
    </main>
  );
  return <Outlet />;
}

function RequireAuth({ roles }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role] || '/forbidden'} replace />;
  return <Outlet />;
}

function PublicOnly() {
  const { user } = useAuth();
  return user ? <Navigate to={ROLE_HOME[user.role] || '/dashboard'} replace /> : <Outlet />;
}

function AuthenticatedShell() { return <AppLayout><Outlet /></AppLayout>; }
function RoleHome() {
  const { user } = useAuth();
  return <Navigate to={ROLE_HOME[user.role] || '/forbidden'} replace />;
}

function UnknownRoute() {
  const { user } = useAuth();
  const location = useLocation();
  return user
    ? <Navigate to={ROLE_HOME[user.role] || '/forbidden'} replace />
    : <Navigate to="/login" replace state={{ from: location }} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<SessionGate />}>
        <Route element={<PublicOnly />}>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route element={<AuthenticatedShell />}>
            <Route path="/" element={<RoleHome />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/profile" element={<PlaceholderPage title="Your profile" description="Profile details and password management will be available in a later milestone." />} />
            <Route path="/tickets/:ticketId" element={<TicketDetailPage />} />
            <Route element={<RequireAuth roles={['AGENT', 'ADMIN']} />}>
              <Route path="/knowledge" element={<KnowledgePage />} />
              <Route path="/knowledge/new" element={<KnowledgeArticlePage isNew />} />
              <Route path="/knowledge/:articleId" element={<KnowledgeArticlePage />} />
            </Route>
            <Route element={<RequireAuth roles={['EMPLOYEE']} />}>
              <Route path="/tickets/mine" element={<TicketListPage mode="employee" />} />
              <Route path="/tickets/new" element={<CreateTicketPage />} />
            </Route>
            <Route element={<RequireAuth roles={['AGENT']} />}>
              <Route path="/queue/mine" element={<TicketListPage mode="my-assigned" />} />
              <Route path="/queue/team" element={<TicketListPage mode="team" />} />
              <Route path="/tickets/all" element={<TicketListPage mode="all" />} />
            </Route>
            <Route element={<RequireAuth roles={['ADMIN']} />}>
              <Route path="/admin/tickets" element={<TicketListPage mode="all" />} />
              <Route path="/admin/users" element={<PlaceholderPage title="Users" description="User management interface is planned for a later milestone." />} />
              <Route path="/admin/teams" element={<PlaceholderPage title="Teams" description="Team management interface is planned for a later milestone." />} />
              <Route path="/admin/categories" element={<PlaceholderPage title="Categories" description="Category management interface is planned for a later milestone." />} />
              <Route path="/admin/sla" element={<SlaPolicyPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="/forbidden" element={<PlaceholderPage title="Access unavailable" description="Your account does not have access to this area." />} />
        <Route path="*" element={<UnknownRoute />} />
      </Route>
    </Routes>
  );
}
