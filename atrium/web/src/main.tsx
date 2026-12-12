import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import '@fontsource-variable/inter';
import './components/arc/foundation.css';
import './index.css';
import { App } from './App';
import { ArcProvider } from './components/arc/lib/arc-provider';
import { I18nProvider, intlLocale, useT } from './lib/i18n';

/** Hands the Arc components the words and locale of the current language. */
function TranslatedArc({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <ArcProvider messages={t.arc} locale={intlLocale()}>
      {children}
    </ArcProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <TranslatedArc>
        <App />
      </TranslatedArc>
    </I18nProvider>
  </StrictMode>,
);
