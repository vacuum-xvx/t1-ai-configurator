import { BrowserRouter, Routes, Route } from 'react-router';
import { Layout } from './components/ui/Layout';
import CalculatePage from './pages/CalculatePage';
import CatalogPage from './pages/CatalogPage';
import StubPage from './pages/StubPage';
import { Toaster } from './components/ui/sonner';

function App() {
  return (
    <>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<CalculatePage />} />
            <Route path="compare" element={<StubPage />} />
            <Route path="history" element={<StubPage />} />
            <Route path="catalog" element={<CatalogPage />} />
            <Route path="tests" element={<StubPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="bottom-right" richColors />
    </>
  );
}

export default App;
