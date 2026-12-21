import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Alert } from '../components/Alert.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { AuthPage } from '../pages/AuthPage.jsx';
import { DashboardPage } from '../pages/DashboardPage.jsx';
import { PlaceholderPage } from '../pages/PlaceholderPage.jsx';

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
            <Route element={<RequireAuth roles={['EMPLOYEE']} />}>
              <Route path="/tickets/mine" element={<PlaceholderPage title="My tickets" description="Your submitted incidents and service requests will appear here." />} />
              <Route path="/tickets/new" element={<PlaceholderPage title="Create a ticket" description="Ticket submission is planned for the next workflow milestone." />} />
            </Route>
            <Route element={<RequireAuth roles={['AGENT']} />}>
              <Route path="/queue/mine" element={<PlaceholderPage title="My queue" description="Tickets assigned to you will appear here when the agent workbench is implemented." />} />
              <Route path="/queue/team" element={<PlaceholderPage title="Team queue" description="Your team’s ticket queue will be available in a later milestone." />} />
              <Route path="/tickets/all" element={<PlaceholderPage title="Accessible tickets" description="Ticket search and filtering will be available in a later milestone." />} />
            </Route>
            <Route element={<RequireAuth roles={['ADMIN']} />}>
              <Route path="/admin/tickets" element={<PlaceholderPage title="Tickets" description="Administrative ticket oversight will be available in a later milestone." />} />
              <Route path="/admin/users" element={<PlaceholderPage title="Users" description="User management interface is planned for a later milestone." />} />
              <Route path="/admin/teams" element={<PlaceholderPage title="Teams" description="Team management interface is planned for a later milestone." />} />
              <Route path="/admin/categories" element={<PlaceholderPage title="Categories" description="Category management interface is planned for a later milestone." />} />
            </Route>
          </Route>
        </Route>
        <Route path="/forbidden" element={<PlaceholderPage title="Access unavailable" description="Your account does not have access to this area." />} />
        <Route path="*" element={<UnknownRoute />} />
      </Route>
    </Routes>
  );
}
