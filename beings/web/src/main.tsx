import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/inter';
import './components/arc/foundation.css';
import './index.css';
import { App } from './App';
import { ArcProvider } from './components/arc/lib/arc-provider';
import { intlLocale, messages } from './lib/i18n';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ArcProvider messages={messages().arc} locale={intlLocale()}>
      <App />
    </ArcProvider>
  </StrictMode>,
);
