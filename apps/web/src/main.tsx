import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { applyTheme } from './theme';
import './theme.css';

applyTheme();

const root = document.getElementById('root');
if (!root) throw new Error('#root missing from index.html');

// Production only: in dev it would sit between Vite and the page. See public/sw.js.
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void navigator.serviceWorker.register('/sw.js');

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
