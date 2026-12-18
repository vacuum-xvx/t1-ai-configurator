import { lazy, Suspense, useEffect, useState } from 'react';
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
import LoginPage from './pages/LoginPage';
import WelcomePage from './pages/WelcomePage';

// Остальные страницы грузятся при первом переходе на них: первый экран не ждёт весь сайт
const CatalogPage = lazy(() => import('./pages/CatalogPage'));
const ComparePage = lazy(() => import('./pages/ComparePage'));
const SharedComparePage = lazy(() =>
  import('./pages/ComparePage').then((m) => ({ default: m.SharedComparePage }))
);
const SharedResultPage = lazy(() =>
  import('./pages/SharedPages').then((m) => ({ default: m.SharedResultPage }))
);
const SharedTestPage = lazy(() =>
  import('./pages/SharedPages').then((m) => ({ default: m.SharedTestPage }))
);
const ComparisonHistoryPage = lazy(() => import('./pages/ComparisonHistoryPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const TestsPage = lazy(() => import('./pages/TestsPage'));
const StandsPage = lazy(() => import('./pages/StandsPage'));
const ResultPage = lazy(() => import('./pages/ResultPage'));
const SettingsPage = lazy(() => import('./pages/SettingPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const ServicePage = lazy(() => import('./pages/ServicePage'));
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

  if (
    pathname === '/welcome' ||
    (pathname === '/' &&
      !new URLSearchParams(search).has('task') &&
      (session.status === 'guest' || session.status === 'error'))
  ) {
    return <WelcomePage signedIn={session.status === 'authenticated'} />;
  }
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

// Старые ссылки из истории и закладок открывают нужный режим общего расчёта.
function LegacyEquipmentRoute() {
  const { state } = useLocation();
  return (
    <Navigate
      replace
      to={state?.copiedForm?.equipment_mode === 'upgrade' ? '/?task=upgrade' : '/?task=check'}
      state={state}
    />
  );
}

function SearchDestination({ catalog = false }: { catalog?: boolean }) {
  const { search } = useLocation();
  const query = new URLSearchParams(search).get('q');
  return catalog ? <CatalogPage key={query} /> : <StandsPage key={query} />;
}

function App() {
  return (
    <TooltipProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            {/* Без входа: сравнение, которым поделился автор */}
            <Route path="/shared/compare/:token" element={<SharedComparePage />} />
            <Route path="/shared/result/:token" element={<SharedResultPage />} />
            <Route path="/shared/test/:token" element={<SharedTestPage />} />
            <Route path="/" element={<AuthenticatedLayout />}>
              <Route index element={<CalculatePage />} />
              <Route path="welcome" element={<WelcomePage />} />
              <Route path="own" element={<LegacyEquipmentRoute />} />
              <Route path="compare" element={<ComparisonHistoryPage />} />
              <Route path="compare/:comparisonId" element={<ComparePage />} />
              <Route path="calculations/:calculationId/compare" element={<ComparePage />} />
              <Route path="result" element={<ResultPage />} />
              <Route path="history" element={<HistoryPage />} />
              <Route path="catalog" element={<SearchDestination catalog />} />
              <Route path="tests/:testId?" element={<TestsPage />} />
              <Route path="stands" element={<SearchDestination />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="service" element={<ServicePage />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster position="bottom-right" richColors closeButton />
    </TooltipProvider>
  );
}

export default App;
