import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { addCollection } from '@iconify/react';
import icons from './icons.json';

addCollection(icons);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root container');

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const key = 'aic_chunk_reload';
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, '1');
    window.location.reload();
  }
});

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
