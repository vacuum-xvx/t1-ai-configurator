import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { addCollection } from '@iconify/react';
import icons from './icons.json';

addCollection(icons);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root container');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
