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
import { api, getApiError, type LoginCredentials } from '@/api';
import { Button } from '@/components/ui/button';
import { Layout } from './components/ui/Layout';
import { TooltipProvider } from '@/components/ui/tooltip';
import CalculatePage from './pages/CalculatePage';
import CatalogPage from './pages/CatalogPage';
import ComparePage from './pages/ComparePage';
import TestsPage from './pages/TestsPage';
import StubPage from './pages/StubPage';
import ResultPage from './pages/ResultPage';
import LoginPage from './pages/LoginPage';
import SettingsPage from './pages/SettingPage';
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

type SessionStatus = 'loading' | 'guest' | 'authenticated' | 'error';

function AuthenticatedLayout() {
  const { pathname, search, hash } = useLocation();
  const from = pathname + search + hash;
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.getCurrentUser(signal).then(
      (user) => {
        if (!signal.aborted) setStatus(user ? 'authenticated' : 'guest');
      },
      (cause) => {
        if (!signal.aborted) setStatus(getApiError(cause).status === 401 ? 'guest' : 'error');
      }
    );
    return () => controller.abort();
  }, [attempt]);

  if (status === 'guest') {
    return <Navigate to="/login" replace state={{ from }} />;
  }
  if (status === 'authenticated') return <Layout />;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      {status === 'loading' ? (
        <p role="status">Проверяем сессию…</p>
      ) : (
        <>
          <p role="alert">Не удалось проверить сессию.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStatus('loading');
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
          <Route path="/" element={<AuthenticatedLayout />}>
            <Route index element={<CalculatePage />} />
            <Route path="own" element={<CalculatePage key="own" ownEquipment />} />
            <Route path="compare" element={<StubPage />} />
            <Route path="calculations/:calculationId/compare" element={<ComparePage />} />
            <Route path="result" element={<ResultPage />} />
            <Route path="history" element={<StubPage />} />
            <Route path="catalog" element={<CatalogPage />} />
            <Route path="tests/:testId?" element={<TestsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="bottom-right" richColors />
    </TooltipProvider>
  );
}

export default App;
