import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { addCollection } from '@iconify/react';
import '@/index.css';
import './styles.css';
import extraIcons from './icons-extra.json';
import icons from '@/icons.json';
import App from './App';

addCollection(icons);
addCollection(extraIcons);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root container');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
