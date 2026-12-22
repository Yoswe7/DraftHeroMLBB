import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App.jsx';

navigator.storage?.persist?.().catch(() => {});

const root = createRoot(document.getElementById('root'));
let updateAvailable = false;

// Prompt-only SW updates so a new deploy never reloads the app mid-draft.
const updateSW = registerSW({
  onNeedRefresh() {
    updateAvailable = true;
    renderApp();
  },
});

function applyUpdate() {
  updateSW?.(true);
}

function renderApp() {
  root.render(
    <StrictMode>
      <App updateAvailable={updateAvailable} onApplyUpdate={applyUpdate} />
    </StrictMode>,
  );
}

renderApp();
