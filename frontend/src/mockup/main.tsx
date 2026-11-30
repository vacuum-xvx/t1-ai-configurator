// Отдельная точка входа макета демо 25.11: открывается по /mockup.html, в прод-сборку не входит.
// Стили и иконки — те же, что у сайта (src/main.tsx), чтобы макет выглядел как его продолжение.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { addCollection } from '@iconify/react';
import '@/index.css';
import icons from '@/icons.json';
import App from './App';

addCollection(icons);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root container');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
