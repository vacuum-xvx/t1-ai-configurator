import { BrowserRouter, Routes, Route } from 'react-router';
import { Layout } from './components/ui/Layout';
import { TooltipProvider } from '@/components/ui/tooltip';
import CalculatePage from './pages/CalculatePage';
import CatalogPage from './pages/CatalogPage';
import ComparePage from './pages/ComparePage';
import TestsPage from './pages/TestsPage';
import StubPage from './pages/StubPage';
import ResultPage from './pages/ResultPage';
import SettingsPage from './pages/SettingPage';
import { Toaster } from './components/ui/sonner';

function App() {
  return (
    <TooltipProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Layout />}>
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
