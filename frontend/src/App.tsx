import { useEffect, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import { api, getApiError, onSessionExpired, type AuthUser, type LoginCredentials } from '@/api';
import { Button } from '@/components/ui/button';
import { Layout } from './components/ui/Layout';
import { TooltipProvider } from '@/components/ui/tooltip';
import CalculatePage from './pages/CalculatePage';
import CatalogPage from './pages/CatalogPage';
import ComparePage, { SharedComparePage } from './pages/ComparePage';
import ComparisonHistoryPage from './pages/ComparisonHistoryPage';
import HistoryPage from './pages/HistoryPage';
import ProfilePage from './pages/ProfilePage';
import TestsPage from './pages/TestsPage';
import StandsPage from './pages/StandsPage';
import ResultPage from './pages/ResultPage';
import LoginPage from './pages/LoginPage';
import SettingsPage from './pages/SettingPage';
import UsersPage from './pages/UsersPage';
import { Toaster } from './components/ui/sonner';

function LoginRoute() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const from = (state as { from?: unknown } | null)?.from;
  const destination = typeof from === 'string' && /^\/(?![/\\])/.test(from) ? from : '/';

  async function login(credentials: LoginCredentials) {
    await api.login(credentials);
    navigate(destination, { replace: true });
  }

  return <LoginPage onLogin={login} />;
}

type Session =
  { status: 'loading' | 'guest' | 'error' } | { status: 'authenticated'; user: AuthUser };

function AuthenticatedLayout() {
  const { pathname, search, hash } = useLocation();
  const from = pathname + search + hash;
  const [session, setSession] = useState<Session>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    return onSessionExpired(() => {
      setSession((current) => (current.status === 'authenticated' ? { status: 'guest' } : current));
    });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.getCurrentUser(signal).then(
      (user) => {
        if (!signal.aborted) {
          setSession(user ? { status: 'authenticated', user } : { status: 'guest' });
        }
      },
      (cause) => {
        if (!signal.aborted) {
          setSession({ status: getApiError(cause).status === 401 ? 'guest' : 'error' });
        }
      }
    );
    return () => controller.abort();
  }, [attempt]);

  if (session.status === 'guest') {
    return <Navigate to="/login" replace state={{ from }} />;
  }
  if (session.status === 'authenticated') return <Layout user={session.user} />;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      {session.status === 'loading' ? (
        <p role="status">Проверяем сессию…</p>
      ) : (
        <>
          <p role="alert">Не удалось проверить сессию.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSession({ status: 'loading' });
                setAttempt((previous) => previous + 1);
              }}
            >
              Повторить
            </Button>
            <Button asChild>
              <Link to="/login" replace state={{ from }}>
                Вход
              </Link>
            </Button>
          </div>
        </>
      )}
    </main>
  );
}

function App() {
  return (
    <TooltipProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          {/* Без входа: сравнение, которым поделился автор */}
          <Route path="/shared/compare/:token" element={<SharedComparePage />} />
          <Route path="/" element={<AuthenticatedLayout />}>
            <Route index element={<CalculatePage />} />
            <Route path="own" element={<CalculatePage key="own" ownEquipment />} />
            <Route path="compare" element={<ComparisonHistoryPage />} />
            <Route path="compare/:comparisonId" element={<ComparePage />} />
            <Route path="calculations/:calculationId/compare" element={<ComparePage />} />
            <Route path="result" element={<ResultPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="profile/:tab?" element={<ProfilePage />} />
            <Route path="catalog" element={<CatalogPage />} />
            <Route path="tests/:testId?" element={<TestsPage />} />
            <Route path="stands" element={<StandsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="users" element={<UsersPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="bottom-right" richColors />
    </TooltipProvider>
  );
}

export default App;
