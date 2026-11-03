import { BrowserRouter, Routes, Route } from 'react-router';
import { Layout } from './components/ui/Layout';
import CalculatePage from './pages/CalculatePage';
import CatalogPage from './pages/CatalogPage';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<CalculatePage />} />
          <Route path="catalog" element={<CatalogPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
